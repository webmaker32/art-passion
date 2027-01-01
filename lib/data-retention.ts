import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { deleteCustomRequest } from "@/lib/custom-requests";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";

/**
 * Lists or deletes old orders and custom requests, as the privacy policy promises
 * ("How long we keep it" in lib/content/legal.ts). Change both together.
 *
 * Deleting cannot be undone, so anything that may still need attention stays:
 * orders that are not finished, orders and accepted requests changed in the
 * last 30 days (a refund may still be due), and accepted requests whose
 * "needed by" date has not passed. Other requests always go after 12 months.
 */
export const ORDER_RETENTION_MONTHS = 6;
export const ACCEPTED_REQUEST_RETENTION_MONTHS = 6;
export const OTHER_REQUEST_RETENTION_MONTHS = 12;
const RECENT_CHANGE_MS = 30 * 24 * 60 * 60 * 1000;

/** Small daily batches: a mistake or a slow service can never clear a table. */
export const MAX_ORDERS_PER_RUN = 50;
export const MAX_REQUESTS_PER_RUN = 20;
/** No new request is started after this, well inside the route's 60 seconds. */
const TIME_LIMIT_MS = 30_000;

/** The same day some months earlier, or that month's last day if it is shorter. */
export function monthsBefore(now: Date, months: number): Date {
  const date = new Date(now);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - months);
  const lastDay = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date;
}

export function expiredOrderWhere(now: Date): Prisma.OrderWhereInput {
  return {
    createdAt: { lt: monthsBefore(now, ORDER_RETENTION_MONTHS) },
    status: { in: ["DELIVERED", "CANCELLED", "REFUNDED"] },
    // Every status or tracking change adds an event.
    events: { none: { createdAt: { gte: new Date(now.getTime() - RECENT_CHANGE_MS) } } },
  };
}

export function expiredRequestWhere(now: Date): Prisma.CustomRequestWhereInput {
  return {
    OR: [
      {
        status: { in: ["ACCEPTED", "COMPLETED"] },
        createdAt: { lt: monthsBefore(now, ACCEPTED_REQUEST_RETENTION_MONTHS) },
        // One accepted late must not disappear the same night.
        updatedAt: { lt: new Date(now.getTime() - RECENT_CHANGE_MS) },
        OR: [{ neededBy: null }, { neededBy: { lt: now } }],
      },
      {
        status: { in: ["NEW", "CONTACTED", "DECLINED"] },
        createdAt: { lt: monthsBefore(now, OTHER_REQUEST_RETENTION_MONTHS) },
      },
    ],
  };
}

export type CleanupResult = {
  ordersDeleted: number;
  requestsDeleted: number;
  failed: number;
  /** Old orders kept because they are not finished. The owner should close them. */
  unfinishedOrdersKept: number;
};

export type CleanupPreview = {
  ordersToDelete: string[];
  requestsToDelete: string[];
  unfinishedOrdersKept: number;
};

/** What the next run would delete. Only reads: nothing is changed or deleted. */
export async function listExpiredRecords(now: Date = new Date()): Promise<CleanupPreview> {
  const [orders, requests, unfinishedOrdersKept] = await Promise.all([
    findExpiredOrders(now),
    findExpiredRequests(now),
    countUnfinishedOrders(now),
  ]);
  logger.info("cleanup_show_only");
  return {
    ordersToDelete: orders.map((order) => order.orderNumber),
    requestsToDelete: requests.map((request) => request.reference),
    unfinishedOrdersKept,
  };
}

function findExpiredOrders(now: Date) {
  return prisma.order.findMany({
    where: expiredOrderWhere(now),
    orderBy: { createdAt: "asc" },
    take: MAX_ORDERS_PER_RUN,
    select: { id: true, orderNumber: true },
  });
}

function findExpiredRequests(now: Date) {
  return prisma.customRequest.findMany({
    where: expiredRequestWhere(now),
    orderBy: { createdAt: "asc" },
    take: MAX_REQUESTS_PER_RUN,
    select: { id: true, reference: true },
  });
}

function countUnfinishedOrders(now: Date) {
  return prisma.order.count({
    where: {
      createdAt: { lt: monthsBefore(now, ORDER_RETENTION_MONTHS) },
      status: { in: ["PENDING", "PAID", "PROCESSING", "SHIPPED"] },
    },
  });
}

/** Permanent. Only called when the owner has set CLEANUP_DELETE to "on". */
export async function deleteExpiredRecords(now: Date = new Date()): Promise<CleanupResult> {
  const startedAt = Date.now();
  const result: CleanupResult = {
    ordersDeleted: 0,
    requestsDeleted: 0,
    failed: 0,
    unfinishedOrdersKept: 0,
  };

  const orders = await findExpiredOrders(now);
  for (const order of orders) {
    try {
      if (await deleteExpiredOrder(order, now)) result.ordersDeleted += 1;
    } catch {
      result.failed += 1;
    }
  }

  const requests = await findExpiredRequests(now);
  for (const [index, request] of requests.entries()) {
    if (Date.now() - startedAt > TIME_LIMIT_MS) {
      result.failed += requests.length - index;
      break;
    }
    try {
      // Checks the rule again, in case it was changed in admin since it was listed.
      const stillExpired = await prisma.customRequest.findFirst({
        where: { AND: [{ id: request.id }, expiredRequestWhere(now)] },
        select: { id: true },
      });
      if (!stillExpired) continue;
      // Photos go first. If one cannot be deleted, the request stays and the
      // next run tries again.
      const deleted = await deleteCustomRequest(request.id, request.reference);
      if (deleted === "storage_failed") {
        result.failed += 1;
        continue;
      }
      if (deleted === "deleted") result.requestsDeleted += 1;
      await prisma.emailLog.deleteMany({ where: { key: { endsWith: `/${request.id}` } } });
    } catch {
      result.failed += 1;
    }
  }

  result.unfinishedOrdersKept = await countUnfinishedOrders(now);

  if (result.failed > 0) logger.error("cleanup_incomplete");
  if (result.unfinishedOrdersKept > 0) logger.warn("cleanup_unfinished_orders");
  logger.info("cleanup_finished");
  return result;
}

/** The order with its items, history and email records, or nothing at all. */
async function deleteExpiredOrder(
  order: { id: string; orderNumber: string },
  now: Date,
): Promise<boolean> {
  return prisma.$transaction(async (transaction) => {
    // Locks the row and checks the rule again, so an order changed in admin
    // since it was listed is left alone.
    const { count } = await transaction.order.updateMany({
      where: { AND: [{ id: order.id }, expiredOrderWhere(now)] },
      data: { accessTokenHash: null },
    });
    if (count !== 1) return false;
    await transaction.orderItem.deleteMany({ where: { orderId: order.id } });
    // The order's history goes with it (ON DELETE CASCADE).
    await transaction.order.delete({ where: { id: order.id }, select: { id: true } });
    await transaction.emailLog.deleteMany({
      where: { key: { endsWith: `/${order.orderNumber}` } },
    });
    return true;
  });
}
