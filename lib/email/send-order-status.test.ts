import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { state, sendMock, orderMock, claimMock, allowMock } = vi.hoisted(() => ({
  state: { tasks: [] as Array<() => unknown>, failScheduling: false },
  sendMock: vi.fn(),
  orderMock: vi.fn(),
  claimMock: vi.fn(),
  allowMock: vi.fn(async () => false),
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
    emailLog: { create: claimMock, update: vi.fn() },
  },
}));

import { Prisma } from "@/generated/prisma/client";
import { env } from "@/lib/env";
import {
  sendOrderStatusEmail,
  sendOrderStatusEmailWithin,
} from "@/lib/email/send-order-status";

const mutableEnv = env as unknown as Record<string, string | undefined>;
const orderNumber = "AP-2026-0001";

const orderRow = {
  orderNumber,
  customerEmail: "ayesha@example.com",
  total: 4450,
  deliveryMethod: "URGENT",
  courier: "LEOPARDS",
  courierName: "Leopards Courier",
  trackingNumber: "LE123456",
};

const kinds = [
  {
    kind: "paid" as const,
    key: "payment-received/AP-2026-0001",
    subject: "Payment received for order AP-2026-0001",
  },
  {
    kind: "shipped" as const,
    key: "order-shipped/AP-2026-0001",
    subject: "Your order AP-2026-0001 is on its way",
  },
];

beforeEach(() => {
  state.tasks = [];
  state.failScheduling = false;
  vi.spyOn(console, "warn").mockImplementation(() => {});
  sendMock.mockReset().mockResolvedValue({ messageId: "m1" });
  orderMock.mockReset().mockResolvedValue(orderRow);
  claimMock.mockReset().mockResolvedValue({ id: "log-1" });
  allowMock.mockClear();
  mutableEnv.GMAIL_USER = "shop@example.com";
  mutableEnv.GMAIL_APP_PASSWORD = "test app pass word";
});

afterEach(() => {
  vi.restoreAllMocks();
  mutableEnv.GMAIL_USER = undefined;
  mutableEnv.GMAIL_APP_PASSWORD = undefined;
});

describe.each(kinds)("the $kind email", ({ kind, key, subject }) => {
  it("is sent to the customer once, under its own key", async () => {
    await expect(sendOrderStatusEmail(kind, orderNumber)).resolves.toBe("sent");
    expect(claimMock).toHaveBeenCalledWith(
      expect.objectContaining({ data: { key } }),
    );
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0][0]).toMatchObject({
      to: { name: "", address: "ayesha@example.com" },
      from: { name: "Art Passion", address: "shop@example.com" },
      subject,
    });
    expect(sendMock.mock.calls[0][0].html).toContain(
      "http://localhost:3000/track-order#AP-2026-0001",
    );
  });

  it("does not use up the customer's email allowance", async () => {
    // The allowance is spent here, and the email still goes out.
    await expect(sendOrderStatusEmail(kind, orderNumber)).resolves.toBe("sent");
    expect(allowMock).not.toHaveBeenCalled();
  });

  it.each([null, ""])("reports no address when the email is %j", async (customerEmail) => {
    orderMock.mockResolvedValue({ ...orderRow, customerEmail });
    await expect(sendOrderStatusEmail(kind, orderNumber)).resolves.toBe("no_address");
    expect(claimMock).not.toHaveBeenCalled();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it.each(["GMAIL_USER", "GMAIL_APP_PASSWORD"])(
    "reports Gmail as not set up when %s is missing, and claims nothing",
    async (name) => {
      mutableEnv[name] = undefined;
      await expect(sendOrderStatusEmail(kind, orderNumber)).resolves.toBe("not_set_up");
      expect(claimMock).not.toHaveBeenCalled();
      expect(sendMock).not.toHaveBeenCalled();
    },
  );

  it("does not send twice", async () => {
    claimMock.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("taken", {
        code: "P2002",
        clientVersion: "test",
      }),
    );
    await expect(sendOrderStatusEmail(kind, orderNumber)).resolves.toBe("duplicate");
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("reports a failure when Gmail refuses the login", async () => {
    sendMock.mockRejectedValue(
      Object.assign(new Error("no"), { code: "EAUTH", responseCode: 535 }),
    );
    await expect(sendOrderStatusEmail(kind, orderNumber)).resolves.toBe("failed");
  });

  it("reports a failure when the order is missing or the database is down", async () => {
    orderMock.mockResolvedValue(null);
    await expect(sendOrderStatusEmail(kind, orderNumber)).resolves.toBe("failed");
    orderMock.mockRejectedValue(new Error("db down"));
    await expect(sendOrderStatusEmail(kind, orderNumber)).resolves.toBe("failed");
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("reads no address, phone number, gift note or token", async () => {
    await sendOrderStatusEmail(kind, orderNumber);
    expect(orderMock.mock.calls[0][0].where).toEqual({ orderNumber });
    expect(Object.keys(orderMock.mock.calls[0][0].select).sort()).toEqual([
      "courier",
      "courierName",
      "customerEmail",
      "deliveryMethod",
      "orderNumber",
      "total",
      "trackingNumber",
    ]);
  });
});

describe("sendOrderStatusEmailWithin", () => {
  it("gives the result when Gmail answers in time", async () => {
    await expect(sendOrderStatusEmailWithin("paid", orderNumber)).resolves.toBe("sent");
  });

  it('gives "sending" when Gmail is slow, and lets the email finish later', async () => {
    let finish: (value: unknown) => void = () => undefined;
    sendMock.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );

    await expect(
      sendOrderStatusEmailWithin("shipped", orderNumber, 10),
    ).resolves.toBe("sending");

    // after() keeps the same email alive: it is not started a second time.
    expect(state.tasks).toHaveLength(1);
    const later = state.tasks[0]();
    await vi.waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    finish({ messageId: "m1" });
    await expect(later).resolves.toBe("sent");
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it("still sends when after() cannot be used", async () => {
    state.failScheduling = true;
    await expect(sendOrderStatusEmailWithin("paid", orderNumber)).resolves.toBe("sent");
  });
});
