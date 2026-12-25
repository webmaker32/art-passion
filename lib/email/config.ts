import { z } from "zod";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

export type MailAccount = {
  /** The shop's Gmail address. Every email is sent from it. */
  user: string;
  appPassword: string;
};

let missingConfigWarned = false;

/**
 * The Gmail settings are optional. When one is missing the shop keeps working
 * normally: emails are skipped and a single warning is logged.
 */
export function getMailAccount(): MailAccount | null {
  const user = env.GMAIL_USER?.trim();
  // Google shows the app password in groups of four; the spaces are not part
  // of it.
  const appPassword = env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");

  if (!user || !appPassword) {
    if (!missingConfigWarned) {
      missingConfigWarned = true;
      logger.warn("email_disabled");
    }
    return null;
  }
  return { user, appPassword };
}

/**
 * Where order and custom request notifications go. Gmail refuses anything but
 * one plain address, so a mistyped value falls back to the shop's own inbox
 * instead of losing every notification.
 */
export function getOwnerEmailAddress(account: MailAccount): string {
  const address = z.email().safeParse(env.ORDER_NOTIFY_EMAIL?.trim());
  return address.success ? address.data : account.user;
}
