import { getMailAccount } from "@/lib/email/config";

/**
 * True when the shop can email customers. Without the Gmail settings the
 * password reset link is hidden, because no email would arrive.
 */
export function canEmailCustomers(): boolean {
  return getMailAccount() !== null;
}
