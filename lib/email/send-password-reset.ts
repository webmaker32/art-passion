import "server-only";

import { getMailAccount } from "@/lib/email/config";
import { buildPasswordResetEmail } from "@/lib/email/password-reset-template";
import { sendEmailOnce } from "@/lib/email/send-email";
import { logger } from "@/lib/logger";
import { absoluteUrl } from "@/lib/seo/site-url";
import { siteConfig } from "@/lib/site-config";

/**
 * Sends the reset link to the customer. Never throws and never logs the
 * address or the link.
 */
export async function sendPasswordResetEmail(input: {
  to: string;
  token: string;
  /** Names the email in EmailLog. Never the token or its hash. */
  resetId: string;
}): Promise<boolean> {
  const account = getMailAccount();
  if (!account) return false;

  const status = await sendEmailOnce(account, {
    key: `password-reset/${input.resetId}`,
    to: input.to,
    message: buildPasswordResetEmail({
      resetUrl: `${absoluteUrl("/reset-password")}?token=${input.token}`,
      storeName: siteConfig.storeName,
    }),
  });
  if (status === "failed") logger.warn("password_reset_email_failed");
  return status === "sent";
}
