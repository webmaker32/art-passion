import type { DeliveryMethod } from "@/generated/prisma/client";
import { getUrgentDelivery, siteConfig } from "@/lib/site-config";

/** Urgent delivery was asked for while it is switched off. */
export class UrgentDeliveryUnavailable extends Error {
  constructor() {
    super("Urgent delivery is not available.");
  }
}

/**
 * The delivery fee in whole rupees. The method is required, so an urgent order
 * can never be priced as standard by leaving it out.
 */
export function calculateShippingFee(
  subtotal: number,
  method: DeliveryMethod,
): number {
  if (!Number.isInteger(subtotal) || subtotal < 0) {
    throw new RangeError("Shipping requires a whole-rupee subtotal of zero or more.");
  }
  if (subtotal === 0) return 0;
  if (method === "URGENT") {
    // Always charged in full: free delivery is for standard delivery only.
    const urgent = getUrgentDelivery();
    if (!urgent) throw new UrgentDeliveryUnavailable();
    return urgent.fee;
  }
  if (subtotal >= siteConfig.freeDeliveryThreshold) return 0;
  return siteConfig.deliveryFee;
}
