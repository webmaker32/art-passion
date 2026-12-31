"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/admin-auth";
import {
  changeOrderStatus,
  correctOrderTracking,
  type ChangeOrderStatusResult,
} from "@/lib/admin-orders";
import {
  cancelOrderSchema,
  markDeliveredSchema,
  markPaidSchema,
  markProcessingSchema,
  shipOrderSchema,
} from "@/lib/admin-order-status";
import {
  sendOrderStatusEmailWithin,
  type StatusEmailKind,
  type StatusEmailStatus,
} from "@/lib/email/send-order-status";

export type AdminOrderActionResult =
  | { success: true; message: string; email?: StatusEmailNote }
  | { success: false; message: string };

/** What happened to the customer's email, shown to the owner. */
export type StatusEmailNote = {
  text: string;
  /** The customer did not get the email, so offer WhatsApp. */
  offerWhatsApp: boolean;
};

const emailNotes: Record<StatusEmailStatus, StatusEmailNote> = {
  sent: { text: "Email sent to the customer.", offerWhatsApp: false },
  duplicate: {
    text: "Email not sent again: it was already sent or tried for this order.",
    offerWhatsApp: false,
  },
  no_address: {
    text: "Email skipped: the customer gave no email address.",
    offerWhatsApp: true,
  },
  not_set_up: {
    text: "Email skipped: the shop's Gmail is not set up.",
    offerWhatsApp: true,
  },
  failed: {
    text: "Email failed: we could not confirm it was sent, and it will not be tried again.",
    offerWhatsApp: true,
  },
  sending: {
    text: "Email is still sending. Gmail is slow, so we cannot confirm it yet.",
    offerWhatsApp: true,
  },
};

/** The status is saved before this runs. An email can never undo it. */
async function withStatusEmail(
  result: AdminOrderActionResult,
  kind: StatusEmailKind,
  orderNumber: string,
): Promise<AdminOrderActionResult> {
  if (!result.success) return result;
  const status = await sendOrderStatusEmailWithin(kind, orderNumber).catch(
    () => "failed" as const,
  );
  return { ...result, email: emailNotes[status] };
}

const unauthorizedResult: AdminOrderActionResult = {
  success: false,
  message: "Your session expired. Please sign in again.",
};

function firstIssueMessage(error: { issues: Array<{ message: string }> }): string {
  return error.issues[0]?.message ?? "Invalid request.";
}

function revalidateOrderPaths(orderNumber: string): void {
  revalidatePath(`/admin/orders/${orderNumber}`);
  revalidatePath("/admin/orders");
  revalidatePath("/admin");
}

function toActionResult(
  result: ChangeOrderStatusResult,
  orderNumber: string,
  successMessage: string,
): AdminOrderActionResult {
  switch (result.status) {
    case "changed":
      revalidateOrderPaths(orderNumber);
      return { success: true, message: successMessage };
    case "not_found":
      return { success: false, message: "That order could not be found." };
    case "invalid_transition":
      return {
        success: false,
        message: "That status change is not allowed from the order's current state.",
      };
    case "conflict":
      return {
        success: false,
        message: "The order changed while you were working. Refresh and try again.",
      };
  }
}

export async function markOrderPaid(
  input: unknown,
): Promise<AdminOrderActionResult> {
  const auth = await assertAdmin();
  if (!auth.authorized) return unauthorizedResult;

  const parsed = markPaidSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: firstIssueMessage(parsed.error) };
  }

  const result = await changeOrderStatus({
    orderNumber: parsed.data.orderNumber,
    toStatus: "PAID",
    paymentReference: parsed.data.paymentReference ?? null,
  });
  return withStatusEmail(
    toActionResult(result, parsed.data.orderNumber, "Order marked as paid."),
    "paid",
    parsed.data.orderNumber,
  );
}

export async function markOrderProcessing(
  input: unknown,
): Promise<AdminOrderActionResult> {
  const auth = await assertAdmin();
  if (!auth.authorized) return unauthorizedResult;

  const parsed = markProcessingSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: firstIssueMessage(parsed.error) };
  }

  const result = await changeOrderStatus({
    orderNumber: parsed.data.orderNumber,
    toStatus: "PROCESSING",
  });
  return toActionResult(
    result,
    parsed.data.orderNumber,
    "Order moved to processing.",
  );
}

export async function shipOrder(
  input: unknown,
): Promise<AdminOrderActionResult> {
  const auth = await assertAdmin();
  if (!auth.authorized) return unauthorizedResult;

  const parsed = shipOrderSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: firstIssueMessage(parsed.error) };
  }

  const result = await changeOrderStatus({
    orderNumber: parsed.data.orderNumber,
    toStatus: "SHIPPED",
    courier: parsed.data.courier,
    courierName: parsed.data.courierName,
    trackingNumber: parsed.data.trackingNumber,
  });
  return withStatusEmail(
    toActionResult(result, parsed.data.orderNumber, "Order marked as shipped."),
    "shipped",
    parsed.data.orderNumber,
  );
}

/** Fixes the courier or tracking number. No status change and no email. */
export async function correctTracking(
  input: unknown,
): Promise<AdminOrderActionResult> {
  const auth = await assertAdmin();
  if (!auth.authorized) return unauthorizedResult;

  const parsed = shipOrderSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: firstIssueMessage(parsed.error) };
  }

  const { status } = await correctOrderTracking(parsed.data);
  switch (status) {
    case "corrected":
      revalidateOrderPaths(parsed.data.orderNumber);
      return {
        success: true,
        message: "Tracking details corrected. No email was sent.",
      };
    case "unchanged":
      return { success: true, message: "Nothing to change." };
    case "not_found":
      return { success: false, message: "That order could not be found." };
    case "not_shipped":
      return {
        success: false,
        message: "Only a shipped or delivered order can be corrected.",
      };
  }
}

export async function markOrderDelivered(
  input: unknown,
): Promise<AdminOrderActionResult> {
  const auth = await assertAdmin();
  if (!auth.authorized) return unauthorizedResult;

  const parsed = markDeliveredSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: firstIssueMessage(parsed.error) };
  }

  const result = await changeOrderStatus({
    orderNumber: parsed.data.orderNumber,
    toStatus: "DELIVERED",
  });
  return toActionResult(result, parsed.data.orderNumber, "Order marked as delivered.");
}

export async function cancelOrder(
  input: unknown,
): Promise<AdminOrderActionResult> {
  const auth = await assertAdmin();
  if (!auth.authorized) return unauthorizedResult;

  const parsed = cancelOrderSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: firstIssueMessage(parsed.error) };
  }

  const result = await changeOrderStatus({
    orderNumber: parsed.data.orderNumber,
    toStatus: "CANCELLED",
    note: parsed.data.note ?? null,
  });
  return toActionResult(result, parsed.data.orderNumber, "Order cancelled and stock restored.");
}
