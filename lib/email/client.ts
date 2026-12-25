import nodemailer, { type Transporter } from "nodemailer";
import type { MailAccount } from "@/lib/email/config";

/**
 * Gmail over SMTP with an app password. Nothing connects until a message is
 * sent, and nothing here logs: SMTP logs would contain addresses.
 *
 * The timeouts keep a slow Gmail from holding the server function open. They
 * never delay a customer, because every email is sent after the response.
 */
export function createGmailTransport(account: MailAccount): Transporter {
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user: account.user, pass: account.appPassword },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    // Messages are built from strings only, never from files or addresses.
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}
