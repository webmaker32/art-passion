import "server-only";

import { prisma } from "@/lib/db";
import { getMailAccount, getOwnerEmailAddress } from "@/lib/email/config";
import { sendEmailOnce } from "@/lib/email/send-email";
import { buildOwnerNewOrderEmail, type OwnerEmailOrder } from "@/lib/email/template";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

export type OwnerEmailResult = {
  /** "duplicate" means this email was already sent, or already tried. */
  status: "sent" | "duplicate" | "skipped" | "failed";
};

/**
 * Sends one new-order notification to the owner.
 *
 * This never throws: a missing configuration, a failed database read and a
 * failed send all resolve to a status, so an order can never be undone because
 * of an email problem.
 */
export async function sendOwnerNewOrderEmail(
  orderNumber: string,
): Promise<OwnerEmailResult> {
  const account = getMailAccount();
  if (!account) {
    return { status: "skipped" };
  }

  try {
    const order = await loadEmailOrder(orderNumber);
    if (!order) {
      logger.warn("notification_failed");
      return { status: "failed" };
    }

    const siteUrl = env.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, "");
    const message = buildOwnerNewOrderEmail(order, {
      adminOrderUrl: `${siteUrl}/admin/orders/${encodeURIComponent(order.orderNumber)}`,
    });

    const status = await sendEmailOnce(account, {
      // Order numbers are never reused, so the key identifies this one email.
      key: `new-order/${order.orderNumber}`,
      to: getOwnerEmailAddress(account),
      // Pressing Reply writes to the customer, when they gave an email.
      replyTo: order.customerEmail,
      message,
    });
    if (status === "failed") logger.warn("notification_failed");
    return { status };
  } catch {
    logger.warn("notification_failed");
    return { status: "failed" };
  }
}

/**
 * Reads only what the owner and customer emails show. The access token hash is never selected and
 * never logged.
 */
export async function loadEmailOrder(orderNumber: string): Promise<OwnerEmailOrder | null> {
  return prisma.order.findUnique({
    where: { orderNumber },
    select: {
      orderNumber: true,
      createdAt: true,
      status: true,
      paymentMethod: true,
      subtotal: true,
      shipping: true,
      deliveryMethod: true,
      total: true,
      giftWrap: true,
      giftWrapFee: true,
      customerName: true,
      customerPhone: true,
      customerEmail: true,
      addressLine1: true,
      addressLine2: true,
      city: true,
      province: true,
      postalCode: true,
      country: true,
      giftNote: true,
      orderNotes: true,
      items: {
        select: {
          productTitle: true,
          variantLabel: true,
          unitPrice: true,
          quantity: true,
          customisation: true,
        },
        orderBy: { id: "asc" },
      },
    },
  });
}
