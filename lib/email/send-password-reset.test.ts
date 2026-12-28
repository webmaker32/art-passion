import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { sendMock, account } = vi.hoisted(() => ({
  sendMock: vi.fn(),
  account: { value: null as null | { user: string; appPassword: string } },
}));
vi.mock("@/lib/email/send-email", () => ({ sendEmailOnce: sendMock }));
vi.mock("@/lib/email/config", () => ({ getMailAccount: () => account.value }));

import { sendPasswordResetEmail } from "@/lib/email/send-password-reset";

const token = "ab".repeat(32);
const input = {
  to: "ayesha@example.com",
  token,
  resetId: "reset_1",
};

beforeEach(() => {
  account.value = { user: "shop@example.com", appPassword: "test" };
  sendMock.mockReset().mockResolvedValue("sent");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("sendPasswordResetEmail", () => {
  it("emails the link and keeps the token out of the log key", async () => {
    await expect(sendPasswordResetEmail(input)).resolves.toBe(true);
    const [, sent] = sendMock.mock.calls[0];
    const url = `http://localhost:3000/reset-password?token=${token}`;
    expect(sent.to).toBe("ayesha@example.com");
    expect(sent.key).toBe("password-reset/reset_1");
    expect(sent.message.html).toContain(url);
    expect(sent.message.text).toContain(url);
    expect(sent.message.text).toContain("1 hour");
  });

  it("logs a fixed message, without the address or link, when it fails", async () => {
    sendMock.mockResolvedValue("failed");
    await expect(sendPasswordResetEmail(input)).resolves.toBe(false);
    const logged = JSON.stringify(vi.mocked(console.warn).mock.calls);
    expect(logged).not.toContain("ayesha");
    expect(logged).not.toContain(token);
  });

  it("does nothing without the Gmail settings", async () => {
    account.value = null;
    await expect(sendPasswordResetEmail(input)).resolves.toBe(false);
    expect(sendMock).not.toHaveBeenCalled();
  });
});
