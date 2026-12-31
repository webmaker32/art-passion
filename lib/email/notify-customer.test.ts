import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { state, sendMock, orderMock, requestMock, claimMock, allowMock } = vi.hoisted(() => ({
  state: { tasks: [] as Array<() => unknown>, failScheduling: false },
  sendMock: vi.fn(),
  orderMock: vi.fn(),
  requestMock: vi.fn(),
  claimMock: vi.fn(),
  allowMock: vi.fn(async () => true),
}));

vi.mock("next/server", () => ({
  after: (task: () => unknown) => {
    if (state.failScheduling) {
      throw new Error("after() was called outside a request scope");
    }
    state.tasks.push(task);
  },
}));
vi.mock("@/lib/rate-limit", () => ({ allowCustomerEmail: allowMock }));
vi.mock("nodemailer", () => ({
  default: { createTransport: () => ({ sendMail: sendMock }) },
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    order: { findUnique: orderMock },
    customRequest: { findUnique: requestMock },
    emailLog: { create: claimMock, update: vi.fn() },
  },
}));

import { env } from "@/lib/env";
import {
  notifyCustomerOfCustomRequest,
  notifyCustomerOfNewOrder,
  sendCustomerOrderEmail,
  sendCustomerRequestEmail,
} from "@/lib/email/notify-customer";

const mutableEnv = env as unknown as Record<string, string | undefined>;
const tokenHash = "ab12".repeat(16);

const orderRow = {
  orderNumber: "AP-2026-0001",
  createdAt: new Date("2026-11-06T14:42:00Z"),
  status: "PENDING",
  paymentMethod: "WALLET_TRANSFER",
  subtotal: 3900,
  shipping: 350,
  deliveryMethod: "STANDARD",
  total: 4250,
  giftWrap: false,
  giftWrapFee: 0,
  customerName: "Ayesha Khan",
  customerPhone: "+923009876543",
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
      customisation: null,
    },
  ],
};

const requestRow = {
  reference: "CR-2026-ABCDEF",
  customerName: "Ayesha Khan",
  customerEmail: "ayesha@example.com",
  productType: "Busy book",
  baseProductTitle: null,
  theme: null,
  itemIdea: "A felt book about animals",
  colours: [],
  coloursSize: null,
  size: null,
  itemsInside: [],
  personalisation: null,
  ageRange: null,
  quantity: 1,
  neededBy: null,
  budget: null,
  notes: null,
  giftWrap: false,
  giftNote: null,
};

const senders = [
  {
    name: "order confirmation",
    send: () => sendCustomerOrderEmail("AP-2026-0001"),
    notify: () => notifyCustomerOfNewOrder("AP-2026-0001"),
    findMock: orderMock,
    row: orderRow,
    key: "order-confirmation/AP-2026-0001",
  },
  {
    name: "request received",
    send: () => sendCustomerRequestEmail("req-1"),
    notify: () => notifyCustomerOfCustomRequest("req-1"),
    findMock: requestMock,
    row: requestRow,
    key: "custom-request-received/req-1",
  },
];

beforeEach(() => {
  state.tasks = [];
  state.failScheduling = false;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  sendMock.mockReset().mockResolvedValue({ messageId: "m1" });
  orderMock.mockReset().mockResolvedValue(orderRow);
  requestMock.mockReset().mockResolvedValue(requestRow);
  claimMock.mockReset().mockResolvedValue({ id: "log-1" });
  mutableEnv.GMAIL_USER = "shop@example.com";
  mutableEnv.GMAIL_APP_PASSWORD = "test app pass word";
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each(senders)("$name email", ({ send, notify, findMock, row, key }) => {
  it("sends one email to the customer under a stable key", async () => {
    await expect(send()).resolves.toEqual({ status: "sent" });
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0][0]).toMatchObject({
      to: { name: "", address: "ayesha@example.com" },
      from: { name: "Art Passion", address: "shop@example.com" },
      html: expect.any(String),
      text: expect.any(String),
    });
    expect(claimMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: { key } }),
    );
  });

  it.each([null, ""])("skips when the customer email is %j", async (customerEmail) => {
    findMock.mockResolvedValue({ ...row, customerEmail });
    await expect(send()).resolves.toEqual({ status: "skipped" });
    expect(claimMock).not.toHaveBeenCalled();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it.each(["GMAIL_USER", "GMAIL_APP_PASSWORD"])(
    "skips without reading anything when %s is missing",
    async (name) => {
      mutableEnv[name] = undefined;
      await expect(send()).resolves.toEqual({ status: "skipped" });
      expect(findMock).not.toHaveBeenCalled();
      expect(claimMock).not.toHaveBeenCalled();
      expect(sendMock).not.toHaveBeenCalled();
    },
  );

  it("reports a failure instead of throwing when Gmail refuses the login", async () => {
    sendMock.mockRejectedValue(
      Object.assign(new Error("no"), { code: "EAUTH", responseCode: 535 }),
    );
    await expect(send()).resolves.toEqual({ status: "failed" });
  });

  it("reports a failure when the row is missing or the database is down", async () => {
    findMock.mockResolvedValue(null);
    await expect(send()).resolves.toEqual({ status: "failed" });
    findMock.mockRejectedValue(new Error("db down"));
    await expect(send()).resolves.toEqual({ status: "failed" });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("waits for after() before sending", async () => {
    notify();
    expect(state.tasks).toHaveLength(1);
    expect(findMock).not.toHaveBeenCalled();
    await state.tasks[0]();
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it("does not throw when after() does, and still sends", async () => {
    state.failScheduling = true;
    expect(notify).not.toThrow();
    await vi.waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
  });

  it("swallows a failure in the scheduled task", async () => {
    findMock.mockRejectedValue(new Error("db down"));
    notify();
    await expect(state.tasks[0]()).resolves.toBeUndefined();
    expect(console.warn).toHaveBeenCalled();
  });
});

describe("private data", () => {
  it("links to the track page and never reads or sends an access token", async () => {
    orderMock.mockResolvedValue({ ...orderRow, accessTokenHash: tokenHash });
    await sendCustomerOrderEmail("AP-2026-0001");
    const { html, text } = sendMock.mock.calls[0][0];
    for (const body of [html, text]) {
      expect(body).toContain("http://localhost:3000/track-order#AP-2026-0001");
      expect(body).not.toContain(tokenHash);
      expect(body).not.toMatch(/token/i);
    }
    expect(JSON.stringify(orderMock.mock.calls[0][0].select)).not.toMatch(/token/i);
  });

  it("never reads or sends the phone number in the request email", async () => {
    requestMock.mockResolvedValue({ ...requestRow, customerPhone: "+923009876543" });
    await sendCustomerRequestEmail("req-1");
    const { html, text } = sendMock.mock.calls[0][0];
    for (const body of [html, text]) {
      expect(body.replace(/\s/g, "")).not.toContain("3009876543");
    }
    expect(requestMock.mock.calls[0][0].select).not.toHaveProperty("customerPhone");
  });
});

describe("email limit", () => {
  it.each(senders)("skips the $name over the limit and claims nothing", async ({ send, findMock, row }) => {
    findMock.mockResolvedValue(row);
    allowMock.mockResolvedValueOnce(false);
    await expect(send()).resolves.toEqual({ status: "skipped" });
    expect(claimMock).not.toHaveBeenCalled();
    expect(sendMock).not.toHaveBeenCalled();
  });
});
