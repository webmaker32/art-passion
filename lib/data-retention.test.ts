import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => {
  const transaction = {
    order: { updateMany: vi.fn(), delete: vi.fn() },
    orderItem: { deleteMany: vi.fn() },
    emailLog: { deleteMany: vi.fn() },
  };
  return {
    transaction,
    findOrders: vi.fn(),
    countOrders: vi.fn(),
    findRequests: vi.fn(),
    recheckRequest: vi.fn(),
    deleteEmails: vi.fn(),
    deleteRequest: vi.fn(),
  };
});

vi.mock("@/lib/db", () => ({
  prisma: {
    order: { findMany: mocks.findOrders, count: mocks.countOrders },
    customRequest: { findMany: mocks.findRequests, findFirst: mocks.recheckRequest },
    emailLog: { deleteMany: mocks.deleteEmails },
    $transaction: (run: (tx: typeof mocks.transaction) => unknown) => run(mocks.transaction),
  },
}));
vi.mock("@/lib/custom-requests", () => ({ deleteCustomRequest: mocks.deleteRequest }));

import {
  deleteExpiredRecords,
  expiredOrderWhere,
  expiredRequestWhere,
  listExpiredRecords,
  MAX_ORDERS_PER_RUN,
  MAX_REQUESTS_PER_RUN,
  monthsBefore,
} from "@/lib/data-retention";
import { policyText } from "@/lib/content/legal";

const now = new Date("2027-06-30T22:00:00Z");

beforeEach(() => {
  vi.resetAllMocks();
  for (const level of ["info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
  mocks.findOrders.mockResolvedValue([{ id: "o1", orderNumber: "AP-2026-0001" }]);
  mocks.findRequests.mockResolvedValue([{ id: "r1", reference: "CR-2026-ABCDEF" }]);
  mocks.recheckRequest.mockResolvedValue({ id: "r1" });
  mocks.countOrders.mockResolvedValue(0);
  mocks.transaction.order.updateMany.mockResolvedValue({ count: 1 });
  mocks.deleteRequest.mockResolvedValue("deleted");
});

describe("monthsBefore", () => {
  it.each([
    ["2027-06-30T22:00:00.000Z", 6, "2026-12-30T22:00:00.000Z"],
    ["2027-08-31T10:00:00.000Z", 6, "2027-02-28T10:00:00.000Z"],
    ["2027-01-15T00:00:00.000Z", 12, "2026-01-15T00:00:00.000Z"],
  ])("%s minus %i months is %s", (from, months, expected) => {
    expect(monthsBefore(new Date(from), months).toISOString()).toBe(expected);
  });
});

describe("what counts as expired", () => {
  it("matches the periods promised in the privacy policy", () => {
    expect(policyText.records).toContain("Orders: 6 months");
    expect(policyText.records).toContain("Custom requests we accept, and their photos: 6 months");
    expect(policyText.records).toContain("we do not accept, and their photos: up to 12 months");
  });

  it("takes only finished orders, 6 months old, with no change in the last 30 days", () => {
    expect(expiredOrderWhere(now)).toEqual({
      createdAt: { lt: new Date("2026-12-30T22:00:00Z") },
      status: { in: ["DELIVERED", "CANCELLED", "REFUNDED"] },
      events: { none: { createdAt: { gte: new Date("2027-05-31T22:00:00Z") } } },
    });
  });

  it("keeps accepted requests 6 months or until needed, and others never past 12", () => {
    expect(expiredRequestWhere(now)).toEqual({
      OR: [
        {
          status: { in: ["ACCEPTED", "COMPLETED"] },
          createdAt: { lt: new Date("2026-12-30T22:00:00Z") },
          updatedAt: { lt: new Date("2027-05-31T22:00:00Z") },
          OR: [{ neededBy: null }, { neededBy: { lt: now } }],
        },
        {
          status: { in: ["NEW", "CONTACTED", "DECLINED"] },
          createdAt: { lt: new Date("2026-06-30T22:00:00Z") },
        },
      ],
    });
  });
});

describe("listExpiredRecords (show only)", () => {
  it("lists the numbers the next run would delete, and changes nothing", async () => {
    mocks.countOrders.mockResolvedValue(2);
    await expect(listExpiredRecords(now)).resolves.toEqual({
      ordersToDelete: ["AP-2026-0001"],
      requestsToDelete: ["CR-2026-ABCDEF"],
      unfinishedOrdersKept: 2,
    });
    expect(mocks.transaction.order.updateMany).not.toHaveBeenCalled();
    expect(mocks.transaction.order.delete).not.toHaveBeenCalled();
    expect(mocks.transaction.orderItem.deleteMany).not.toHaveBeenCalled();
    expect(mocks.transaction.emailLog.deleteMany).not.toHaveBeenCalled();
    expect(mocks.deleteRequest).not.toHaveBeenCalled();
    expect(mocks.deleteEmails).not.toHaveBeenCalled();
  });

  it("looks for exactly the same records as the real clean-up", async () => {
    await listExpiredRecords(now);
    await deleteExpiredRecords(now);
    expect(mocks.findOrders.mock.calls[0]).toEqual(mocks.findOrders.mock.calls[1]);
    expect(mocks.findRequests.mock.calls[0]).toEqual(mocks.findRequests.mock.calls[1]);
  });
});

describe("deleteExpiredRecords", () => {
  it("deletes an order with its items and email records, and a request", async () => {
    await expect(deleteExpiredRecords(now)).resolves.toEqual({
      ordersDeleted: 1,
      requestsDeleted: 1,
      failed: 0,
      unfinishedOrdersKept: 0,
    });
    expect(mocks.transaction.orderItem.deleteMany).toHaveBeenCalledWith({ where: { orderId: "o1" } });
    expect(mocks.transaction.order.updateMany).toHaveBeenCalledWith({
      where: { AND: [{ id: "o1" }, expiredOrderWhere(now)] },
      data: { accessTokenHash: null },
    });
    expect(mocks.transaction.order.delete).toHaveBeenCalledExactlyOnceWith({
      where: { id: "o1" },
      select: { id: true },
    });
    expect(mocks.transaction.emailLog.deleteMany).toHaveBeenCalledWith({
      where: { key: { endsWith: "/AP-2026-0001" } },
    });
    expect(mocks.deleteRequest).toHaveBeenCalledWith("r1", "CR-2026-ABCDEF");
    expect(mocks.deleteEmails).toHaveBeenCalledWith({ where: { key: { endsWith: "/r1" } } });
  });

  it("works in small batches", async () => {
    await deleteExpiredRecords(now);
    expect(mocks.findOrders).toHaveBeenCalledWith(expect.objectContaining({ take: MAX_ORDERS_PER_RUN }));
    expect(mocks.findRequests).toHaveBeenCalledWith(expect.objectContaining({ take: MAX_REQUESTS_PER_RUN }));
  });

  it("leaves an order alone when it changed after it was listed", async () => {
    mocks.transaction.order.updateMany.mockResolvedValue({ count: 0 });
    const result = await deleteExpiredRecords(now);
    expect(result.ordersDeleted).toBe(0);
    expect(mocks.transaction.orderItem.deleteMany).not.toHaveBeenCalled();
    expect(mocks.transaction.order.delete).not.toHaveBeenCalled();
  });

  it("carries on after one order fails", async () => {
    mocks.findOrders.mockResolvedValue([
      { id: "o1", orderNumber: "AP-2026-0001" },
      { id: "o2", orderNumber: "AP-2026-0002" },
    ]);
    mocks.transaction.order.delete.mockRejectedValueOnce(new Error("private detail"));
    const result = await deleteExpiredRecords(now);
    expect(result).toMatchObject({ ordersDeleted: 1, requestsDeleted: 1, failed: 1 });
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("private detail");
  });

  it("reports a request whose photos could not be deleted, and keeps its email record", async () => {
    mocks.deleteRequest.mockResolvedValue("storage_failed");
    const result = await deleteExpiredRecords(now);
    expect(result).toMatchObject({ requestsDeleted: 0, failed: 1 });
    expect(mocks.deleteEmails).not.toHaveBeenCalled();
  });

  it("leaves a request alone when it changed after it was listed", async () => {
    mocks.recheckRequest.mockResolvedValue(null);
    const result = await deleteExpiredRecords(now);
    expect(result).toMatchObject({ requestsDeleted: 0, failed: 0 });
    expect(mocks.recheckRequest).toHaveBeenCalledWith({
      where: { AND: [{ id: "r1" }, expiredRequestWhere(now)] },
      select: { id: true },
    });
    expect(mocks.deleteRequest).not.toHaveBeenCalled();
  });

  it("stops starting requests when photo storage is slow, and reports the rest", async () => {
    mocks.findRequests.mockResolvedValue([
      { id: "r1", reference: "CR-2026-ABCDEF" },
      { id: "r2", reference: "CR-2026-ABCDEG" },
      { id: "r3", reference: "CR-2026-ABCDEH" },
    ]);
    let clock = 0;
    const dateNow = vi.spyOn(Date, "now").mockImplementation(() => clock);
    mocks.deleteRequest.mockImplementation(async () => {
      clock += 31_000;
      return "deleted";
    });
    const result = await deleteExpiredRecords(now);
    dateNow.mockRestore();
    expect(result).toMatchObject({ requestsDeleted: 1, failed: 2 });
    expect(mocks.deleteRequest).toHaveBeenCalledOnce();
  });

  it("counts old unfinished orders instead of deleting them", async () => {
    mocks.countOrders.mockResolvedValue(3);
    const result = await deleteExpiredRecords(now);
    expect(result.unfinishedOrdersKept).toBe(3);
    expect(console.warn).toHaveBeenCalledOnce();
  });
});
