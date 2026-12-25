import "server-only";

import { after } from "next/server";
import {
  customRequestDetailSelect,
  readItemsInside,
} from "@/lib/custom-request-details";
import { prisma } from "@/lib/db";
import { getMailAccount, getOwnerEmailAddress } from "@/lib/email/config";
import { buildOwnerCustomRequestEmail } from "@/lib/email/custom-request-template";
import { sendEmailOnce } from "@/lib/email/send-email";
import type { OwnerEmailResult } from "@/lib/email/send-owner-new-order";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

/**
 * Emails the owner about a saved custom request and, once Gmail accepts it,
 * stamps ownerNotifiedAt so admin can show whether the email went out.
 *
 * Never throws: the request is already saved, and an email problem must not
 * change what the customer sees.
 */
export async function sendOwnerCustomRequestEmail(
  id: string,
  photosChosen = 0,
): Promise<OwnerEmailResult> {
  const account = getMailAccount();
  if (!account) return { status: "skipped" };

  try {
    const request = await prisma.customRequest.findUnique({
      where: { id },
      select: {
        reference: true,
        createdAt: true,
        customerName: true,
        customerPhone: true,
        customerEmail: true,
        ...customRequestDetailSelect,
      },
    });
    if (!request) {
      logger.warn("notification_failed");
      return { status: "failed" };
    }

    const siteUrl = env.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, "");
    const message = buildOwnerCustomRequestEmail(
      { ...request, itemsInside: readItemsInside(request.itemsInside) },
      {
        adminRequestUrl: `${siteUrl}/admin/requests/${encodeURIComponent(id)}`,
        photosChosen,
      },
    );
    const status = await sendEmailOnce(account, {
      key: `custom-request/${id}`,
      to: getOwnerEmailAddress(account),
      replyTo: request.customerEmail,
      message,
    });
    if (status === "failed") logger.warn("notification_failed");
    if (status !== "sent") return { status };

    await prisma.customRequest.update({
      where: { id },
      data: { ownerNotifiedAt: new Date() },
      select: { id: true },
    });
    return { status: "sent" };
  } catch {
    logger.warn("notification_failed");
    return { status: "failed" };
  }
}

/** Runs the email after the response, like the new-order notification. */
export function notifyOwnerOfCustomRequest(id: string, photosChosen = 0): void {
  const run = async (): Promise<void> => {
    try {
      await sendOwnerCustomRequestEmail(id, photosChosen);
    } catch {
      logger.warn("notification_failed");
    }
  };
  try {
    after(run);
  } catch {
    void run();
  }
}
