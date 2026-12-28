import "server-only";

import { after } from "next/server";
import {
  customRequestDetailSelect,
  readItemsInside,
} from "@/lib/custom-request-details";
import { prisma } from "@/lib/db";
import { getMailAccount } from "@/lib/email/config";
import {
  buildCustomerOrderEmail,
  buildCustomerRequestEmail,
} from "@/lib/email/customer-templates";
import { sendEmailOnce } from "@/lib/email/send-email";
import { loadEmailOrder, type OwnerEmailResult } from "@/lib/email/send-owner-new-order";
import { logger } from "@/lib/logger";
import { allowCustomerEmail } from "@/lib/rate-limit";
import { absoluteUrl } from "@/lib/seo/site-url";

/**
 * Sends the order confirmation, when the customer gave an email address.
 * Never throws: the order is already saved.
 */
export async function sendCustomerOrderEmail(
  orderNumber: string,
): Promise<OwnerEmailResult> {
  const account = getMailAccount();
  if (!account) return { status: "skipped" };

  try {
    const order = await loadEmailOrder(orderNumber);
    if (!order) {
      logger.warn("customer_email_failed");
      return { status: "failed" };
    }
    if (!order.customerEmail) return { status: "skipped" };
    if (!(await allowCustomerEmail(order.customerEmail))) {
      logger.warn("customer_email_limited");
      return { status: "skipped" };
    }

    const status = await sendEmailOnce(account, {
      key: `order-confirmation/${order.orderNumber}`,
      to: order.customerEmail,
      message: buildCustomerOrderEmail(order, {
        // After the "#", so the order number is not sent to the server or kept
        // in its logs. The page fills it in and asks for the phone number.
        trackUrl: `${absoluteUrl("/track-order")}#${order.orderNumber}`,
      }),
    });
    if (status === "failed") logger.warn("customer_email_failed");
    return { status };
  } catch {
    logger.warn("customer_email_failed");
    return { status: "failed" };
  }
}

/** Sends "we received your request", when the customer gave an email address. */
export async function sendCustomerRequestEmail(
  id: string,
): Promise<OwnerEmailResult> {
  const account = getMailAccount();
  if (!account) return { status: "skipped" };

  try {
    const request = await prisma.customRequest.findUnique({
      where: { id },
      select: {
        reference: true,
        customerName: true,
        customerEmail: true,
        ...customRequestDetailSelect,
      },
    });
    if (!request) {
      logger.warn("customer_email_failed");
      return { status: "failed" };
    }
    const { customerEmail, ...details } = request;
    if (!customerEmail) return { status: "skipped" };
    if (!(await allowCustomerEmail(customerEmail))) {
      logger.warn("customer_email_limited");
      return { status: "skipped" };
    }

    const status = await sendEmailOnce(account, {
      key: `custom-request-received/${id}`,
      to: customerEmail,
      message: buildCustomerRequestEmail({
        ...details,
        itemsInside: readItemsInside(details.itemsInside),
      }),
    });
    if (status === "failed") logger.warn("customer_email_failed");
    return { status };
  } catch {
    logger.warn("customer_email_failed");
    return { status: "failed" };
  }
}

/**
 * Runs an email after the response, so the customer never waits for it.
 * `after` throws outside a request (scripts, tests); the email then runs on its
 * own. Neither path can throw to the caller.
 */
function runAfterResponse(send: () => Promise<unknown>): void {
  const run = async (): Promise<void> => {
    try {
      await send();
    } catch {
      logger.warn("customer_email_failed");
    }
  };
  try {
    after(run);
  } catch {
    void run();
  }
}

export function notifyCustomerOfNewOrder(orderNumber: string): void {
  runAfterResponse(() => sendCustomerOrderEmail(orderNumber));
}

export function notifyCustomerOfCustomRequest(id: string): void {
  runAfterResponse(() => sendCustomerRequestEmail(id));
}
