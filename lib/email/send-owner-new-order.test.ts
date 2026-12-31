import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { sendMock, findUniqueMock, claimMock } = vi.hoisted(() => ({
  sendMock: vi.fn(),
  findUniqueMock: vi.fn(),
  claimMock: vi.fn(),
}));

vi.mock("nodemailer", () => ({
  default: { createTransport: () => ({ sendMail: sendMock }) },
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    order: { findUnique: findUniqueMock },
    emailLog: { create: claimMock, update: vi.fn() },
  },
}));

import { env } from "@/lib/env";
import { sendOwnerNewOrderEmail } from "@/lib/email/send-owner-new-order";

const mutableEnv = env as unknown as Record<string, string | undefined>;

const orderRow = {
  orderNumber: "AP-2026-0001",
  createdAt: new Date("2026-11-06T14:42:00Z"),
  status: "PENDING",
  paymentMethod: "WALLET_TRANSFER",
  subtotal: 3900,
  shipping: 350,
  deliveryMethod: "STANDARD",
  total: 4250,
  customerName: "Ayesha Khan",
  customerPhone: "03001234567",
  customerEmail: "ayesha@example.com",
  addressLine1: "House 12, Street 4",
  addressLine2: null,
  city: "Islamabad",
  province: "Islamabad Capital Territory",
  postalCode: "44000",
  country: "Pakistan",
  giftNote: null,
  orderNotes: null,
  items: [
    {
      productTitle: "Sample: Woodland Friends Felt Play Set",
      variantLabel: "Small set",
      unitPrice: 3900,
      quantity: 1,
    },
  ],
};

describe("sendOwnerNewOrderEmail", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    sendMock.mockReset().mockResolvedValue({ messageId: "m1" });
    findUniqueMock.mockReset().mockResolvedValue(orderRow);
    claimMock.mockReset().mockResolvedValue({ id: "log-1" });
    mutableEnv.GMAIL_USER = "shop@example.com";
    mutableEnv.GMAIL_APP_PASSWORD = "test app pass word";
    mutableEnv.ORDER_NOTIFY_EMAIL = "owner@example.com";
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends one email to the owner, and Reply goes to the customer", async () => {
    await expect(sendOwnerNewOrderEmail("AP-2026-0001")).resolves.toEqual({
      status: "sent",
    });

    expect(sendMock).toHaveBeenCalledTimes(1);
    const [payload] = sendMock.mock.calls[0];
    expect(payload).toMatchObject({
      to: { name: "", address: "owner@example.com" },
      from: { name: "Art Passion", address: "shop@example.com" },
      replyTo: { name: "", address: "ayesha@example.com" },
      subject: "New order AP-2026-0001, Rs 4,250",
    });
    expect(claimMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: { key: "new-order/AP-2026-0001" } }),
    );
    expect(payload.html).toContain("http://localhost:3000/admin/orders/AP-2026-0001");
    expect(payload.text).toContain("Ayesha Khan");
    expect(payload.html).not.toMatch(/accessToken/i);
    expect(payload.text).not.toMatch(/[0-9a-f]{32,}/i);
  });

  it("reads the delivery method and marks an urgent order in the subject", async () => {
    findUniqueMock.mockResolvedValue({ ...orderRow, deliveryMethod: "URGENT" });
    await sendOwnerNewOrderEmail("AP-2026-0001");
    expect(findUniqueMock.mock.calls[0][0].select.deliveryMethod).toBe(true);
    expect(sendMock.mock.calls[0][0].subject).toBe(
      "URGENT: New order AP-2026-0001, Rs 4,250",
    );
  });

  it("leaves out Reply-To when the customer gave no email", async () => {
    findUniqueMock.mockResolvedValue({ ...orderRow, customerEmail: null });
    await sendOwnerNewOrderEmail("AP-2026-0001");
    expect(sendMock.mock.calls[0][0]).not.toHaveProperty("replyTo");
  });

  it.each(["", "Owner <owner@example.com>", "a@example.com, b@example.com"])(
    "writes to the shop's Gmail when the owner address is %j",
    async (value) => {
      mutableEnv.ORDER_NOTIFY_EMAIL = value;
      await sendOwnerNewOrderEmail("AP-2026-0001");
      expect(sendMock.mock.calls[0][0].to.address).toBe("shop@example.com");
    },
  );

  it.each(["GMAIL_USER", "GMAIL_APP_PASSWORD"])(
    "skips without touching anything when %s is missing",
    async (name) => {
      mutableEnv[name] = undefined;
      await expect(sendOwnerNewOrderEmail("AP-2026-0001")).resolves.toEqual({
        status: "skipped",
      });
      expect(sendMock).not.toHaveBeenCalled();
      expect(findUniqueMock).not.toHaveBeenCalled();
      expect(claimMock).not.toHaveBeenCalled();
    },
  );

  it("reports a failure instead of throwing when Gmail refuses the login", async () => {
    sendMock.mockRejectedValue(
      Object.assign(new Error("no"), { code: "EAUTH", responseCode: 535 }),
    );
    await expect(sendOwnerNewOrderEmail("AP-2026-0001")).resolves.toEqual({
      status: "failed",
    });
  });

  it("reports a failure when the order cannot be read", async () => {
    findUniqueMock.mockResolvedValue(null);

    await expect(sendOwnerNewOrderEmail("AP-2026-9999")).resolves.toEqual({
      status: "failed",
    });
    expect(sendMock).not.toHaveBeenCalled();
  });
});
