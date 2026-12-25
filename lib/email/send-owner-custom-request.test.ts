import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { sendMock, findUniqueMock, updateMock, claimMock } = vi.hoisted(() => ({
  sendMock: vi.fn(),
  findUniqueMock: vi.fn(),
  updateMock: vi.fn(),
  claimMock: vi.fn(),
}));

vi.mock("nodemailer", () => ({
  default: { createTransport: () => ({ sendMail: sendMock }) },
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    customRequest: { findUnique: findUniqueMock, update: updateMock },
    emailLog: { create: claimMock, update: vi.fn() },
  },
}));

import { env } from "@/lib/env";
import { sendOwnerCustomRequestEmail } from "@/lib/email/send-owner-custom-request";

const mutableEnv = env as unknown as Record<string, string | undefined>;

const row = {
  reference: "CR-2026-ABCDEF",
  createdAt: new Date("2026-12-02T08:00:00Z"),
  customerName: "Ayesha <b>Khan</b>",
  customerPhone: "+923001234567",
  customerEmail: null,
  itemIdea: "Felt name banner",
  quantity: 2,
  productType: null,
  baseProductTitle: null,
  theme: null,
  colours: [],
  coloursSize: "Pink, 60 cm",
  size: null,
  itemsInside: [],
  personalisation: null,
  ageRange: null,
  giftWrap: false,
  giftNote: null,
  neededBy: new Date("2026-12-20T00:00:00Z"),
  budget: 2500,
  notes: null,
};

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  sendMock.mockReset();
  findUniqueMock.mockReset().mockResolvedValue(row);
  updateMock.mockReset().mockResolvedValue({ id: "req-1" });
  claimMock.mockReset().mockResolvedValue({ id: "log-1" });
  mutableEnv.GMAIL_USER = "shop@example.com";
  mutableEnv.GMAIL_APP_PASSWORD = "test app pass word";
  mutableEnv.ORDER_NOTIFY_EMAIL = "owner@example.com";
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("sendOwnerCustomRequestEmail", () => {
  it("sends once under a stable key and records the time", async () => {
    sendMock.mockResolvedValue({ messageId: "e1" });

    await expect(sendOwnerCustomRequestEmail("req-1")).resolves.toEqual({
      status: "sent",
    });
    expect(sendMock).toHaveBeenCalledTimes(1);
    const [payload] = sendMock.mock.calls[0];
    expect(claimMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: { key: "custom-request/req-1" } }),
    );
    expect(payload.to).toEqual({ name: "", address: "owner@example.com" });
    // No customer email: replies stay with the shop.
    expect(payload).not.toHaveProperty("replyTo");
    expect(payload.subject).toBe("New custom request CR-2026-ABCDEF");
    expect(payload.html).toContain("/admin/requests/req-1");
    expect(payload.html).toContain("Ayesha &lt;b&gt;Khan&lt;/b&gt;");
    expect(payload.text).toContain("0300 1234567");
    expect(payload.text).toContain("20 Dec 2026");
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "req-1" },
        data: { ownerNotifiedAt: expect.any(Date) },
      }),
    );
  });

  it("lets the owner reply straight to a customer who gave an email", async () => {
    findUniqueMock.mockResolvedValue({ ...row, customerEmail: "a@example.com" });
    sendMock.mockResolvedValue({ messageId: "e1" });
    await sendOwnerCustomRequestEmail("req-1");
    expect(sendMock.mock.calls[0][0].replyTo).toEqual({
      name: "",
      address: "a@example.com",
    });
  });

  it("retries once, then leaves the request unconfirmed", async () => {
    sendMock.mockRejectedValue(
      Object.assign(new Error("no route"), { code: "ECONNREFUSED" }),
    );

    await expect(sendOwnerCustomRequestEmail("req-1")).resolves.toEqual({
      status: "failed",
    });
    expect(sendMock).toHaveBeenCalledTimes(2);
    expect(claimMock).toHaveBeenCalledTimes(1);
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("skips without touching the database when email is not configured", async () => {
    mutableEnv.GMAIL_APP_PASSWORD = "";
    await expect(sendOwnerCustomRequestEmail("req-1")).resolves.toEqual({
      status: "skipped",
    });
    expect(findUniqueMock).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("never throws, even if recording the send time fails", async () => {
    sendMock.mockResolvedValue({ messageId: "e1" });
    updateMock.mockRejectedValue(new Error("db down"));
    await expect(sendOwnerCustomRequestEmail("req-1")).resolves.toEqual({
      status: "failed",
    });
  });
});
