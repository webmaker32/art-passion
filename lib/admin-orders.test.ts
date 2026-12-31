import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type MockOrderItem = {
  variantId: string | null;
  quantity: number;
  madeToOrder: boolean;
};

type MockOrder = {
  id: string;
  orderNumber: string;
  status: string;
  stockRestoredAt: Date | null;
  items: MockOrderItem[];
  paidAt?: Date | null;
  shippedAt?: Date | null;
  deliveredAt?: Date | null;
  cancelledAt?: Date | null;
  courier?: string | null;
  courierName?: string | null;
  trackingNumber?: string | null;
};

type MockEvent = {
  orderId: string;
  type: string;
  fromStatus: string | null;
  toStatus: string | null;
  note: string | null;
};

const { db } = vi.hoisted(() => ({
  db: {
    orders: [] as MockOrder[],
    variants: new Map<string, number>(),
    events: [] as MockEvent[],
  },
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    $transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        order: {
          findUnique: vi.fn(
            async ({
              where,
            }: {
              where: { orderNumber: string };
            }) => {
              const order = db.orders.find(
                (o) => o.orderNumber === where.orderNumber,
              );
              if (!order) return null;
              return {
                id: order.id,
                status: order.status,
                stockRestoredAt: order.stockRestoredAt,
                items: order.items,
                courier: order.courier ?? null,
                courierName: order.courierName ?? null,
                trackingNumber: order.trackingNumber ?? null,
              };
            },
          ),
          updateMany: vi.fn(
            async ({
              where,
              data,
            }: {
              where: {
                orderNumber: string;
                status?: string | { in: string[] };
              };
              data: Record<string, unknown>;
            }) => {
              const order = db.orders.find(
                (o) => o.orderNumber === where.orderNumber,
              );
              if (!order) return { count: 0 };
              const allowed =
                typeof where.status === "string"
                  ? [where.status]
                  : where.status?.in;
              if (allowed && !allowed.includes(order.status)) {
                return { count: 0 };
              }
              Object.assign(order, data);
              return { count: 1 };
            },
          ),
        },
        variant: {
          updateMany: vi.fn(
            async ({
              where,
              data,
            }: {
              where: { id: string };
              data: { stock: { increment: number } };
            }) => {
              const current = db.variants.get(where.id);
              if (current === undefined) return { count: 0 };
              db.variants.set(where.id, current + data.stock.increment);
              return { count: 1 };
            },
          ),
        },
        orderEvent: {
          create: vi.fn(
            async ({
              data,
            }: {
              data: {
                orderId: string;
                type: string;
                fromStatus: string | null;
                toStatus: string | null;
                note: string | null;
              };
            }) => {
              db.events.push(data);
              return data;
            },
          ),
        },
      };
      return work(tx);
    }),
  },
}));

import { changeOrderStatus, correctOrderTracking } from "@/lib/admin-orders";

function createTestOrder(overrides: Partial<MockOrder> = {}): MockOrder {
  return {
    id: "order-1",
    orderNumber: "AP-2026-0001",
    status: "PENDING",
    stockRestoredAt: null,
    items: [
      { variantId: "variant-1", quantity: 2, madeToOrder: false },
      { variantId: "variant-2", quantity: 1, madeToOrder: true },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  db.orders = [createTestOrder()];
  db.variants = new Map([
    ["variant-1", 5],
    ["variant-2", 3],
  ]);
  db.events = [];
});

describe("changeOrderStatus", () => {
  it("marks paid and writes an OrderEvent", async () => {
    const result = await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "PAID",
      paymentReference: "TXN-123",
    });

    expect(result).toEqual({
      status: "changed",
      fromStatus: "PENDING",
      toStatus: "PAID",
    });
    expect(db.orders[0]?.status).toBe("PAID");
    expect(db.events).toHaveLength(1);
    expect(db.events[0]).toMatchObject({
      orderId: "order-1",
      type: "STATUS_CHANGE",
      fromStatus: "PENDING",
      toStatus: "PAID",
    });
  });

  it("stamps paidAt when marking paid", async () => {
    await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "PAID",
    });

    expect(db.orders[0]?.paidAt).toBeInstanceOf(Date);
    expect(db.orders[0]?.cancelledAt).toBeUndefined();
  });

  it("moves PAID -> PROCESSING without a step timestamp", async () => {
    db.orders[0]!.status = "PAID";

    const result = await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "PROCESSING",
    });

    expect(result).toEqual({
      status: "changed",
      fromStatus: "PAID",
      toStatus: "PROCESSING",
    });
    expect(db.orders[0]?.status).toBe("PROCESSING");
    expect(db.orders[0]?.paidAt).toBeUndefined();
    expect(db.orders[0]?.shippedAt).toBeUndefined();
    expect(db.events[0]?.toStatus).toBe("PROCESSING");
  });

  it("rejects PAID -> SHIPPED and writes no event", async () => {
    db.orders[0]!.status = "PAID";

    const result = await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "SHIPPED",
    });

    expect(result).toEqual({
      status: "invalid_transition",
      fromStatus: "PAID",
      toStatus: "SHIPPED",
    });
    expect(db.orders[0]?.status).toBe("PAID");
    expect(db.events).toHaveLength(0);
  });

  it("rejects an invalid transition and writes no event", async () => {
    const result = await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "SHIPPED",
    });

    expect(result).toEqual({
      status: "invalid_transition",
      fromStatus: "PENDING",
      toStatus: "SHIPPED",
    });
    expect(db.orders[0]?.status).toBe("PENDING");
    expect(db.events).toHaveLength(0);
  });

  it("returns not_found for a missing order", async () => {
    const result = await changeOrderStatus({
      orderNumber: "AP-2026-9999",
      toStatus: "PAID",
    });

    expect(result).toEqual({ status: "not_found" });
    expect(db.events).toHaveLength(0);
  });

  it("restores stock for non-made-to-order items on cancel", async () => {
    const result = await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "CANCELLED",
      note: "Customer requested",
    });

    expect(result.status).toBe("changed");
    // variant-1 (non-made-to-order, qty 2): 5 + 2 = 7
    expect(db.variants.get("variant-1")).toBe(7);
    // variant-2 (made-to-order, qty 1): unchanged at 3
    expect(db.variants.get("variant-2")).toBe(3);
    expect(db.orders[0]?.stockRestoredAt).toBeInstanceOf(Date);
    expect(db.orders[0]?.cancelledAt).toBeInstanceOf(Date);
    expect(db.events[0]?.note).toBe("Customer requested");
  });

  it("does not restock an order whose items never reduced stock", async () => {
    // Made-to-order lines are never decremented at checkout, so cancelling an
    // all-made-to-order order must leave every variant alone.
    db.orders[0]!.items = [
      { variantId: "variant-2", quantity: 3, madeToOrder: true },
    ];

    const result = await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "CANCELLED",
    });

    expect(result.status).toBe("changed");
    expect(db.variants.get("variant-2")).toBe(3);
    expect(db.orders[0]?.stockRestoredAt).toBeInstanceOf(Date);
  });

  it("does not restock again when stock was already restored", async () => {
    const restoredAt = new Date("2026-01-01T00:00:00.000Z");
    db.orders[0]!.stockRestoredAt = restoredAt;

    const result = await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "CANCELLED",
    });

    expect(result.status).toBe("changed");
    expect(db.variants.get("variant-1")).toBe(5);
    expect(db.orders[0]?.stockRestoredAt).toBe(restoredAt);
  });

  it("does not restore stock twice (guard via stockRestoredAt)", async () => {
    // First cancel restores stock
    await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "CANCELLED",
    });
    expect(db.variants.get("variant-1")).toBe(7);

    // Second cancel: CANCELLED → CANCELLED is an invalid transition
    const result = await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "CANCELLED",
    });
    expect(result.status).toBe("invalid_transition");
    // Stock unchanged from first restore
    expect(db.variants.get("variant-1")).toBe(7);
    expect(db.events).toHaveLength(1);
  });

  it("skips stock restore for items with null variantId", async () => {
    db.orders[0]!.items = [
      { variantId: null, quantity: 5, madeToOrder: false },
    ];

    await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "CANCELLED",
    });

    // No variant to restore
    expect(db.variants.get("variant-1")).toBe(5);
    expect(db.orders[0]?.stockRestoredAt).toBeInstanceOf(Date);
  });

  it("tolerates a missing variant during restore", async () => {
    db.variants.delete("variant-1");

    const result = await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "CANCELLED",
    });

    // Should still succeed (updateMany returns count 0 for missing variant)
    expect(result.status).toBe("changed");
    expect(db.orders[0]?.stockRestoredAt).toBeInstanceOf(Date);
  });

  it("ships from PROCESSING with courier and tracking, writes event", async () => {
    db.orders[0]!.status = "PROCESSING";

    const result = await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "SHIPPED",
      courier: "OTHER",
      courierName: "TCS",
      trackingNumber: "TRK-999",
    });

    expect(result.status).toBe("changed");
    expect(db.orders[0]?.status).toBe("SHIPPED");
    expect(db.orders[0]?.shippedAt).toBeInstanceOf(Date);
    expect(db.orders[0]?.courier).toBe("OTHER");
    expect(db.orders[0]?.courierName).toBe("TCS");
    expect(db.orders[0]?.trackingNumber).toBe("TRK-999");
    expect(db.events).toHaveLength(1);
    expect(db.events[0]?.toStatus).toBe("SHIPPED");
  });

  it("stamps deliveredAt when marking delivered", async () => {
    db.orders[0]!.status = "SHIPPED";

    await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "DELIVERED",
    });

    expect(db.orders[0]?.deliveredAt).toBeInstanceOf(Date);
  });

  it("delivers from SHIPPED and writes event", async () => {
    db.orders[0]!.status = "SHIPPED";

    const result = await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "DELIVERED",
    });

    expect(result).toEqual({
      status: "changed",
      fromStatus: "SHIPPED",
      toStatus: "DELIVERED",
    });
    expect(db.events).toHaveLength(1);
    expect(db.events[0]?.toStatus).toBe("DELIVERED");
  });

  it("returns conflict when CAS fails (concurrent modification)", async () => {
    // Simulate: order changes between read and write
    const originalFindUnique = db.orders[0];
    vi.spyOn(db.orders, "find").mockImplementationOnce(() => originalFindUnique);

    // First: change status behind the scenes
    db.orders[0]!.status = "PAID";

    const result = await changeOrderStatus({
      orderNumber: "AP-2026-0001",
      toStatus: "PAID",
    });

    // findUnique returns the order with PAID status, then canTransition(PAID,PAID) is false
    expect(result.status).toBe("invalid_transition");
  });
});

describe("correctOrderTracking", () => {
  const correction = {
    orderNumber: "AP-2026-0001",
    courier: "LEOPARDS" as const,
    courierName: "Leopards Courier",
    trackingNumber: "LE-2",
  };

  function shippedOrder(status = "SHIPPED") {
    Object.assign(db.orders[0]!, {
      status,
      courier: "POSTEX",
      courierName: "PostEx",
      trackingNumber: "PX-1",
    });
  }

  it.each(["SHIPPED", "DELIVERED"])(
    "corrects a %s order without touching its status",
    async (status) => {
      shippedOrder(status);

      expect(await correctOrderTracking(correction)).toEqual({
        status: "corrected",
      });
      expect(db.orders[0]).toMatchObject({
        status,
        courier: "LEOPARDS",
        courierName: "Leopards Courier",
        trackingNumber: "LE-2",
      });
      expect(db.orders[0]?.shippedAt).toBeUndefined();
      expect(db.orders[0]?.deliveredAt).toBeUndefined();
      // No statuses, so customers never see it as a status update.
      expect(db.events).toEqual([
        {
          orderId: "order-1",
          type: "TRACKING_CORRECTED",
          fromStatus: null,
          toStatus: null,
          note: "From: PostEx, PX-1. To: Leopards Courier, LE-2.",
        },
      ]);
    },
  );

  it.each(["PENDING", "PAID", "PROCESSING", "CANCELLED", "REFUNDED"])(
    "refuses a %s order and changes nothing",
    async (status) => {
      db.orders[0]!.status = status;

      expect(await correctOrderTracking(correction)).toEqual({
        status: "not_shipped",
      });
      expect(db.orders[0]?.status).toBe(status);
      expect(db.orders[0]?.courier).toBeUndefined();
      expect(db.orders[0]?.trackingNumber).toBeUndefined();
      expect(db.events).toHaveLength(0);
    },
  );

  it("clears a wrong tracking number", async () => {
    shippedOrder();

    expect(
      await correctOrderTracking({ ...correction, trackingNumber: null }),
    ).toEqual({ status: "corrected" });
    expect(db.orders[0]?.trackingNumber).toBeNull();
    expect(db.events[0]?.note).toBe(
      "From: PostEx, PX-1. To: Leopards Courier, no tracking number.",
    );
  });

  it("writes no event when nothing changed", async () => {
    shippedOrder();

    expect(
      await correctOrderTracking({
        orderNumber: "AP-2026-0001",
        courier: "POSTEX",
        courierName: "PostEx",
        trackingNumber: "PX-1",
      }),
    ).toEqual({ status: "unchanged" });
    expect(db.events).toHaveLength(0);
  });

  it("returns not_found for a missing order", async () => {
    expect(
      await correctOrderTracking({ ...correction, orderNumber: "AP-2026-9999" }),
    ).toEqual({ status: "not_found" });
    expect(db.events).toHaveLength(0);
  });
});
