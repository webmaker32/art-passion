import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { mocks } = vi.hoisted(() => ({
  mocks: {
    authorized: false,
    changeCalls: [] as Array<Record<string, unknown>>,
    correct: vi.fn(),
    email: vi.fn(),
    result: { status: "changed", fromStatus: "PAID", toStatus: "PROCESSING" } as Record<
      string,
      unknown
    >,
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

vi.mock("@/lib/admin-auth", () => ({
  assertAdmin: vi.fn(async () =>
    mocks.authorized
      ? { authorized: true, userId: "admin-1" }
      : { authorized: false },
  ),
}));

vi.mock("@/lib/admin-orders", () => ({
  changeOrderStatus: vi.fn(async (input: Record<string, unknown>) => {
    mocks.changeCalls.push(input);
    return mocks.result;
  }),
  correctOrderTracking: mocks.correct,
}));

vi.mock("@/lib/email/send-order-status", () => ({
  sendOrderStatusEmailWithin: mocks.email,
}));

import {
  cancelOrder,
  correctTracking,
  markOrderDelivered,
  markOrderPaid,
  markOrderProcessing,
  shipOrder,
} from "@/actions/admin-orders";

const unauthorized = {
  success: false,
  message: "Your session expired. Please sign in again.",
};

const orderNumber = "AP-2026-0001";

beforeEach(() => {
  mocks.authorized = false;
  mocks.changeCalls = [];
  mocks.correct.mockReset().mockResolvedValue({ status: "corrected" });
  mocks.email.mockReset().mockResolvedValue("sent");
  mocks.result = { status: "changed", fromStatus: "PAID", toStatus: "PROCESSING" };
});

describe("admin order actions reject unauthenticated calls", () => {
  it("markOrderPaid is blocked", async () => {
    const result = await markOrderPaid({ orderNumber, paymentReference: "TXN123456" });
    expect(result).toEqual(unauthorized);
    expect(mocks.changeCalls).toHaveLength(0);
  });

  it("markOrderProcessing is blocked", async () => {
    const result = await markOrderProcessing({ orderNumber });
    expect(result).toEqual(unauthorized);
    expect(mocks.changeCalls).toHaveLength(0);
  });

  it("shipOrder is blocked", async () => {
    const result = await shipOrder({
      orderNumber,
      courier: "OTHER",
      courierName: "TCS",
      trackingNumber: "TRK1",
    });
    expect(result).toEqual(unauthorized);
    expect(mocks.changeCalls).toHaveLength(0);
    expect(mocks.email).not.toHaveBeenCalled();
  });

  it("correctTracking is blocked", async () => {
    const result = await correctTracking({ orderNumber, courier: "POSTEX" });
    expect(result).toEqual(unauthorized);
    expect(mocks.correct).not.toHaveBeenCalled();
  });

  it("markOrderDelivered is blocked", async () => {
    const result = await markOrderDelivered({ orderNumber });
    expect(result).toEqual(unauthorized);
    expect(mocks.changeCalls).toHaveLength(0);
  });

  it("cancelOrder is blocked", async () => {
    const result = await cancelOrder({ orderNumber, note: "Customer changed their mind" });
    expect(result).toEqual(unauthorized);
    expect(mocks.changeCalls).toHaveLength(0);
  });
});

describe("admin order actions allow an authenticated admin", () => {
  beforeEach(() => {
    mocks.authorized = true;
  });

  it("moves an order to processing", async () => {
    const result = await markOrderProcessing({ orderNumber });

    expect(result).toEqual({ success: true, message: "Order moved to processing." });
    expect(mocks.changeCalls[0]).toEqual({ orderNumber, toStatus: "PROCESSING" });
  });

  it("cancels with the note and reports the stock restore", async () => {
    mocks.result = { status: "changed", fromStatus: "PAID", toStatus: "CANCELLED" };

    const result = await cancelOrder({ orderNumber, note: "refund sent" });

    expect(result).toEqual({
      success: true,
      message: "Order cancelled and stock restored.",
    });
    expect(mocks.changeCalls[0]).toEqual({
      orderNumber,
      toStatus: "CANCELLED",
      note: "refund sent",
    });
  });

  it("returns the server message for a rejected transition", async () => {
    mocks.result = { status: "invalid_transition", fromStatus: "PAID", toStatus: "SHIPPED" };

    const result = await shipOrder({ orderNumber, courier: "POSTEX" });

    expect(result).toEqual({
      success: false,
      message: "That status change is not allowed from the order's current state.",
    });
    expect(mocks.email).not.toHaveBeenCalled();
  });

  it("rejects an unknown order number before touching the order", async () => {
    const result = await markOrderPaid({ orderNumber: "not-an-order" });

    expect(result.success).toBe(false);
    expect(mocks.changeCalls).toHaveLength(0);
  });
});

describe("the customer's status email", () => {
  beforeEach(() => {
    mocks.authorized = true;
  });

  const steps = [
    {
      kind: "paid",
      message: "Order marked as paid.",
      run: () => markOrderPaid({ orderNumber }),
    },
    {
      kind: "shipped",
      message: "Order marked as shipped.",
      run: () =>
        shipOrder({ orderNumber, courier: "POSTEX", trackingNumber: "PX-1" }),
    },
  ];

  it.each(steps)("sends the $kind email after the change is saved", async ({ kind, message, run }) => {
    mocks.email.mockImplementation(async () => {
      expect(mocks.changeCalls).toHaveLength(1);
      return "sent";
    });

    expect(await run()).toEqual({
      success: true,
      message,
      email: { text: "Email sent to the customer.", offerWhatsApp: false },
    });
    expect(mocks.email).toHaveBeenCalledTimes(1);
    expect(mocks.email).toHaveBeenCalledWith(kind, orderNumber);
  });

  it.each(
    steps.flatMap((step) =>
      [
        { status: "failed", text: /^Email failed/, offerWhatsApp: true },
        { status: "sending", text: /still sending/, offerWhatsApp: true },
        { status: "no_address", text: /gave no email address/, offerWhatsApp: true },
        { status: "not_set_up", text: /Gmail is not set up/, offerWhatsApp: true },
        { status: "duplicate", text: /^Email not sent again/, offerWhatsApp: false },
      ].map((note) => ({ ...step, ...note })),
    ),
  )("keeps the $kind change when the email is $status", async ({ run, message, status, text, offerWhatsApp }) => {
    mocks.email.mockResolvedValue(status);
    expect(await run()).toEqual({
      success: true,
      message,
      email: { text: expect.stringMatching(text), offerWhatsApp },
    });
  });

  it.each(steps)("keeps the $kind change even if the email code throws", async ({ run }) => {
    mocks.email.mockRejectedValue(new Error("boom"));
    expect(await run()).toMatchObject({
      success: true,
      email: { offerWhatsApp: true },
    });
  });

  it("saves the picked courier with the shop's own name", async () => {
    await shipOrder({ orderNumber, courier: "LEOPARDS", trackingNumber: "" });
    expect(mocks.changeCalls[0]).toEqual({
      orderNumber,
      toStatus: "SHIPPED",
      courier: "LEOPARDS",
      courierName: "Leopards Courier",
      trackingNumber: null,
    });
  });

  it("refuses to ship with an unnamed other courier, and emails nobody", async () => {
    expect(await shipOrder({ orderNumber, courier: "OTHER" })).toEqual({
      success: false,
      message: "Type the courier's name.",
    });
    expect(mocks.changeCalls).toHaveLength(0);
    expect(mocks.email).not.toHaveBeenCalled();
  });

  it("emails nobody for processing, delivered or cancelled", async () => {
    await markOrderProcessing({ orderNumber });
    await markOrderDelivered({ orderNumber });
    await cancelOrder({ orderNumber });
    expect(mocks.changeCalls).toHaveLength(3);
    expect(mocks.email).not.toHaveBeenCalled();
  });
});

describe("correctTracking", () => {
  beforeEach(() => {
    mocks.authorized = true;
  });

  it.each([
    ["corrected", true, "Tracking details corrected. No email was sent."],
    ["unchanged", true, "Nothing to change."],
    ["not_found", false, "That order could not be found."],
    ["not_shipped", false, "Only a shipped or delivered order can be corrected."],
  ])("reports %s and never emails or changes the status", async (status, success, message) => {
    mocks.correct.mockResolvedValue({ status });

    expect(
      await correctTracking({ orderNumber, courier: "OTHER", courierName: "TCS" }),
    ).toEqual({ success, message });
    expect(mocks.correct).toHaveBeenCalledWith({
      orderNumber,
      courier: "OTHER",
      courierName: "TCS",
      trackingNumber: null,
    });
    expect(mocks.email).not.toHaveBeenCalled();
    expect(mocks.changeCalls).toHaveLength(0);
  });

  it("refuses bad input before touching the order", async () => {
    const result = await correctTracking({ orderNumber, courier: "TCS" });
    expect(result).toEqual({ success: false, message: "Choose a courier." });
    expect(mocks.correct).not.toHaveBeenCalled();
  });
});
