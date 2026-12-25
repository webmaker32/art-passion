import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { sendMock, transportMock, createMock, updateMock } = vi.hoisted(() => ({
  sendMock: vi.fn(),
  transportMock: vi.fn(),
  createMock: vi.fn(),
  updateMock: vi.fn(),
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: (options: unknown) => {
      transportMock(options);
      return { sendMail: sendMock };
    },
  },
}));
vi.mock("@/lib/db", () => ({
  prisma: { emailLog: { create: createMock, update: updateMock } },
}));

import { Prisma } from "@/generated/prisma/client";
import { sendEmailOnce } from "@/lib/email/send-email";
import { classifySendError } from "@/lib/email/send-error";

const account = { user: "shop@example.com", appPassword: "testapppassword" };
const input = {
  key: "order-confirmation/AP-2026-0001",
  to: "customer@example.com",
  message: { subject: "Hello", html: "<p>Hi</p>", text: "Hi" },
};
const smtpError = (fields: Record<string, unknown>) =>
  Object.assign(new Error("smtp"), fields);
const savedStatus = () => updateMock.mock.calls[0]?.[0].data.status;

beforeEach(() => {
  sendMock.mockReset().mockResolvedValue({ messageId: "m1" });
  transportMock.mockReset();
  createMock.mockReset().mockResolvedValue({ id: "log-1" });
  updateMock.mockReset().mockResolvedValue({ id: "log-1" });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("sendEmailOnce", () => {
  it("claims the email before sending and marks it sent", async () => {
    sendMock.mockImplementation(async () => {
      expect(createMock).toHaveBeenCalledTimes(1);
      return { messageId: "m1" };
    });

    await expect(sendEmailOnce(account, input)).resolves.toBe("sent");
    expect(savedStatus()).toBe("SENT");
    // The log holds the key only, never the address or the content.
    expect(createMock.mock.calls[0][0].data).toEqual({ key: input.key });
  });

  it("uses Gmail over a secure connection with short timeouts", async () => {
    await sendEmailOnce(account, input);
    expect(transportMock).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user: "shop@example.com", pass: "testapppassword" },
        connectionTimeout: 10_000,
        disableFileAccess: true,
        disableUrlAccess: true,
      }),
    );
  });

  it("does not send again when the key was already used", async () => {
    createMock.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("taken", {
        code: "P2002",
        clientVersion: "test",
      }),
    );
    await expect(sendEmailOnce(account, input)).resolves.toBe("duplicate");
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("sends nothing, and does not throw, when the claim cannot be saved", async () => {
    createMock.mockRejectedValue(new Error("table is missing"));
    await expect(sendEmailOnce(account, input)).resolves.toBe("failed");
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("retries once when Gmail could not be reached", async () => {
    sendMock
      .mockRejectedValueOnce(smtpError({ code: "ESOCKET", originalCode: "ECONNREFUSED" }))
      .mockResolvedValueOnce({ messageId: "m1" });
    await expect(sendEmailOnce(account, input)).resolves.toBe("sent");
    expect(sendMock).toHaveBeenCalledTimes(2);
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it("gives up after the second try", async () => {
    sendMock.mockRejectedValue(smtpError({ code: "EDNS" }));
    await expect(sendEmailOnce(account, input)).resolves.toBe("failed");
    expect(sendMock).toHaveBeenCalledTimes(2);
    expect(savedStatus()).toBe("FAILED");
  });

  it("never sends again when Gmail may already have the email", async () => {
    sendMock.mockRejectedValue(
      smtpError({ code: "ETIMEDOUT", timeoutType: "SOCKET_TIMEOUT", command: "CONN" }),
    );
    await expect(sendEmailOnce(account, input)).resolves.toBe("failed");
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(savedStatus()).toBe("UNSURE");
  });

  it("still counts as sent when saving the result fails", async () => {
    updateMock.mockRejectedValue(new Error("db down"));
    await expect(sendEmailOnce(account, input)).resolves.toBe("sent");
  });

  it("passes addresses as objects, so one field cannot name several people", async () => {
    await sendEmailOnce(account, { ...input, replyTo: "a@example.com" });
    expect(sendMock.mock.calls[0][0]).toMatchObject({
      from: { name: "Art Passion", address: "shop@example.com" },
      to: { name: "", address: "customer@example.com" },
      replyTo: { name: "", address: "a@example.com" },
    });
  });
});

describe("classifySendError", () => {
  it.each([
    ["wrong app password", { code: "EAUTH", responseCode: 535 }, "rejected"],
    ["login refused without a reply", { code: "EAUTH" }, "rejected"],
    ["address refused", { code: "EENVELOPE", responseCode: 550 }, "rejected"],
    ["message refused", { code: "EMESSAGE", responseCode: 552 }, "rejected"],
    ["Gmail busy", { code: "EENVELOPE", responseCode: 421 }, "retry"],
    ["connect timeout", { code: "ETIMEDOUT", timeoutType: "CONNECT_TIMEOUT" }, "retry"],
    ["no DNS", { code: "EDNS" }, "retry"],
    ["connection reset", { code: "ESOCKET", originalCode: "ECONNRESET" }, "unsure"],
    ["closed early", { code: "ECONNECTION" }, "unsure"],
    ["unknown", {}, "unsure"],
  ])("%s", (_name, fields, expected) => {
    expect(classifySendError(smtpError(fields))).toBe(expected);
  });

  it("treats a non-error as unsure", () => {
    expect(classifySendError(null)).toBe("unsure");
  });
});
