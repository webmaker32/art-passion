import { z } from "zod";
import type { OrderStatus } from "@/generated/prisma/client";
import { COURIER_NAMES } from "@/lib/delivery";

/**
 * Allowed forward transitions. REFUNDED stays in the enum but is intentionally
 * not a target yet; refunds are handled manually and recorded as a note.
 */
const orderStatusTransitions: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ["PAID", "CANCELLED"],
  PAID: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
  REFUNDED: [],
};

export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus,
): boolean {
  return orderStatusTransitions[from]?.includes(to) ?? false;
}

export function allowedNextStatuses(from: OrderStatus): readonly OrderStatus[] {
  return orderStatusTransitions[from] ?? [];
}

const orderNumberSchema = z.string().max(64).regex(/^AP-\d{4}-\d{4,}$/, {
  message: "Unknown order number.",
});

const optionalNote = z.string().trim().max(500).optional().or(z.literal(""));

export const markPaidSchema = z.object({
  orderNumber: orderNumberSchema,
  paymentReference: optionalNote,
});

/**
 * The courier from the list. The shop's own name is saved for PostEx and
 * Leopards, so `courier` and `courierName` can never disagree.
 */
export const shipOrderSchema = z
  .object({
    orderNumber: orderNumberSchema,
    courier: z.enum(["POSTEX", "LEOPARDS", "OTHER"], "Choose a courier."),
    courierName: z.string().trim().max(120).optional().default(""),
    trackingNumber: z.string().trim().max(120).optional().default(""),
  })
  .refine((value) => value.courier !== "OTHER" || value.courierName !== "", {
    message: "Type the courier's name.",
    path: ["courierName"],
  })
  .transform((value) => ({
    orderNumber: value.orderNumber,
    courier: value.courier,
    courierName:
      value.courier === "OTHER"
        ? value.courierName
        : COURIER_NAMES[value.courier],
    trackingNumber: value.trackingNumber || null,
  }));

export const markProcessingSchema = z.object({
  orderNumber: orderNumberSchema,
});

export const markDeliveredSchema = z.object({
  orderNumber: orderNumberSchema,
});

export const cancelOrderSchema = z.object({
  orderNumber: orderNumberSchema,
  note: optionalNote,
});

export const adminLoginSchema = z.object({
  email: z
    .string()
    .trim()
    .max(200)
    .refine((value) => z.email().safeParse(value).success, "Enter a valid email address."),
  password: z.string().min(1, "Enter your password.").max(200),
});
