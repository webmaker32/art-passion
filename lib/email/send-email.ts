import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { createGmailTransport } from "@/lib/email/client";
import type { MailAccount } from "@/lib/email/config";
import { classifySendError } from "@/lib/email/send-error";
import { siteConfig } from "@/lib/site-config";

export type EmailMessage = {
  subject: string;
  html: string;
  text: string;
};

export type SendEmailInput = {
  /**
   * Names this one email, for example "new-order/AP-2026-0001". A key is only
   * ever sent once. It is stored, so it must not hold an address or a secret.
   */
  key: string;
  to: string;
  /** Replies go to the shop's Gmail when this is left out. */
  replyTo?: string | null;
  message: EmailMessage;
};

export type SendEmailResult = "sent" | "duplicate" | "failed";

/** One retry, and only when Gmail certainly did not take the first attempt. */
export const EMAIL_ATTEMPTS = 2;

/**
 * Sends one email at most once.
 *
 * Gmail has no idempotency key, so the email is claimed in EmailLog first: the
 * unique key lets only one caller through, even when two run at the same time.
 * If it is unclear whether Gmail took the email, it is not sent again. A rare
 * missing email is better than a customer getting the same one twice.
 *
 * Never throws and never logs the address or the content.
 */
export async function sendEmailOnce(
  account: MailAccount,
  { key, to, replyTo, message }: SendEmailInput,
): Promise<SendEmailResult> {
  try {
    await prisma.emailLog.create({ data: { key }, select: { id: true } });
  } catch (error) {
    const alreadyClaimed =
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002";
    // Without a claim there is no promise of "once", so nothing is sent.
    return alreadyClaimed ? "duplicate" : "failed";
  }

  const status = await deliver(account, { to, replyTo, message });
  try {
    await prisma.emailLog.update({
      where: { key },
      data: { status },
      select: { id: true },
    });
  } catch {
    // The row stays SENDING, which also stops a second send.
  }
  return status === "SENT" ? "sent" : "failed";
}

async function deliver(
  account: MailAccount,
  { to, replyTo, message }: Omit<SendEmailInput, "key">,
): Promise<"SENT" | "FAILED" | "UNSURE"> {
  for (let attempt = 1; attempt <= EMAIL_ATTEMPTS; attempt += 1) {
    try {
      await createGmailTransport(account).sendMail({
        // Address objects are used as they are. A plain string would be read
        // as a list, so one field could name several people.
        from: { name: siteConfig.storeName, address: account.user },
        to: { name: "", address: to },
        ...(replyTo ? { replyTo: { name: "", address: replyTo } } : {}),
        subject: message.subject,
        html: message.html,
        text: message.text,
      });
      return "SENT";
    } catch (error) {
      const failure = classifySendError(error);
      if (failure === "unsure") return "UNSURE";
      if (failure === "rejected") return "FAILED";
    }
  }
  return "FAILED";
}
