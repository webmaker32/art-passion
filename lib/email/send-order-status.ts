import "server-only";

import { after } from "next/server";
import { prisma } from "@/lib/db";
import { getMailAccount } from "@/lib/email/config";
import {
  buildCustomerPaidEmail,
  buildCustomerShippedEmail,
} from "@/lib/email/customer-templates";
import { sendEmailOnce } from "@/lib/email/send-email";
import { logger } from "@/lib/logger";
import { absoluteUrl } from "@/lib/seo/site-url";

export type StatusEmailKind = "paid" | "shipped";

export type StatusEmailStatus =
  | "sent"
  | "duplicate"
  | "no_address"
  | "not_set_up"
  | "failed"
  | "sending";

/** How long the admin waits for Gmail before the note says "still sending". */
export const STATUS_EMAIL_WAIT_MS = 8_000;

const emails = {
  paid: { key: "payment-received", build: buildCustomerPaidEmail },
  shipped: { key: "order-shipped", build: buildCustomerShippedEmail },
} as const;

/**
 * Sends "Payment received" or "Your order is on its way", at most once per
 * order. Never throws: the status change is already saved.
 *
 * It does not use allowCustomerEmail. Only the admin can start these, and each
 * order gets each email once, so new orders must not use up their allowance.
 */
export async function sendOrderStatusEmail(
  kind: StatusEmailKind,
  orderNumber: string,
): Promise<StatusEmailStatus> {
  try {
    const account = getMailAccount();
    // No address, phone number or gift message is read.
    const order = await prisma.order.findUnique({
      where: { orderNumber },
      select: {
        orderNumber: true,
        customerEmail: true,
        total: true,
        deliveryMethod: true,
        courier: true,
        courierName: true,
        trackingNumber: true,
      },
    });
    if (!order) {
      logger.warn("customer_email_failed");
      return "failed";
    }
    const { customerEmail, ...details } = order;
    if (!customerEmail) return "no_address";
    if (!account) return "not_set_up";

    const { key, build } = emails[kind];
    const status = await sendEmailOnce(account, {
      key: `${key}/${order.orderNumber}`,
      to: customerEmail,
      message: build(details, {
        // The same link as the order confirmation: no private token.
        trackUrl: `${absoluteUrl("/track-order")}#${order.orderNumber}`,
      }),
    });
    if (status === "failed") logger.warn("customer_email_failed");
    return status;
  } catch {
    logger.warn("customer_email_failed");
    return "failed";
  }
}

/**
 * Starts the email and waits a short time for the result. A slow Gmail gives
 * "sending": the email carries on after the response.
 */
export async function sendOrderStatusEmailWithin(
  kind: StatusEmailKind,
  orderNumber: string,
  waitMs: number = STATUS_EMAIL_WAIT_MS,
): Promise<StatusEmailStatus> {
  const sending = sendOrderStatusEmail(kind, orderNumber);
  try {
    after(() => sending);
  } catch {
    // Outside a request (tests, scripts) the email simply runs on its own.
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<StatusEmailStatus>((resolve) => {
    timer = setTimeout(() => resolve("sending"), waitMs);
  });
  try {
    return await Promise.race([sending, slow]);
  } finally {
    clearTimeout(timer);
  }
}
