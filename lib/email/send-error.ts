/**
 * What a failed send means for a retry:
 * - "retry": Gmail certainly did not take the email, and may next time.
 * - "rejected": Gmail certainly did not take it, and would refuse it again.
 * - "unsure": the connection was lost at a point where Gmail may already have
 *   accepted the email. Sending again could deliver it twice.
 */
export type SendFailure = "retry" | "rejected" | "unsure";

const BEFORE_SENDING_TIMEOUTS = new Set([
  "CONNECT_TIMEOUT",
  "GREETING_TIMEOUT",
  "UPGRADE_TIMEOUT",
]);
const NEVER_CONNECTED = new Set([
  "EDNS",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ENETUNREACH",
  "EHOSTUNREACH",
]);
const NOT_ACCEPTED = new Set(["EAUTH", "ENOAUTH", "EENVELOPE"]);

/**
 * Nodemailer's `command` is not used: it is "CONN" both for a connection that
 * never opened and for one that dropped after the message was handed over.
 */
export function classifySendError(error: unknown): SendFailure {
  if (!error || typeof error !== "object") return "unsure";
  const { code, originalCode, responseCode, timeoutType } = error as Record<
    string,
    unknown
  >;

  // Gmail answered and said no: 4xx is "try later", 5xx is final.
  if (typeof responseCode === "number" && responseCode >= 400) {
    return responseCode < 500 ? "retry" : "rejected";
  }
  if (typeof code === "string" && NOT_ACCEPTED.has(code)) return "rejected";
  if (typeof timeoutType === "string" && BEFORE_SENDING_TIMEOUTS.has(timeoutType)) {
    return "retry";
  }
  if (
    [code, originalCode].some(
      (value) => typeof value === "string" && NEVER_CONNECTED.has(value),
    )
  ) {
    return "retry";
  }
  return "unsure";
}
