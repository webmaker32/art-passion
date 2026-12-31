import type { Courier, DeliveryMethod } from "@/generated/prisma/client";

/**
 * Delivery method and courier names, and the couriers' tracking links.
 *
 * Safe for the browser: it holds no fees and reads no settings.
 */

export const COURIER_NAMES = {
  POSTEX: "PostEx",
  LEOPARDS: "Leopards Courier",
} as const satisfies Partial<Record<Courier, string>>;

export const DELIVERY_METHOD_LABELS: Record<DeliveryMethod, string> = {
  STANDARD: "Standard delivery (PostEx)",
  URGENT: "Urgent delivery (Leopards Courier)",
};

/**
 * The label on the delivery fee row. It comes from the saved order, never from
 * the on/off switch, so old urgent orders still read correctly.
 */
export function deliveryRowLabel(method: DeliveryMethod): string {
  return method === "URGENT" ? DELIVERY_METHOD_LABELS.URGENT : "Delivery";
}

/** The courier normally used for each delivery method. */
export function defaultCourier(method: DeliveryMethod): Courier {
  return method === "URGENT" ? "LEOPARDS" : "POSTEX";
}

export type TrackingLink = {
  label: string;
  href: string;
  /** False when the customer has to type the number on the courier's page. */
  includesNumber: boolean;
};

/** Letters, digits and dashes: every courier number looks like this. */
const PLAIN_TRACKING_NUMBER = /^[A-Za-z0-9-]{4,40}$/;

const POSTEX_TRACKING_PAGE = "https://postex.pk/tracking";
/**
 * Leopards' page only puts the number in its address after a search fails, so
 * a link with the number could wrongly say "record not found". The customer
 * pastes the number instead. Both pages were checked on 30 December 2026.
 */
const LEOPARDS_TRACKING_PAGE = "https://pk.leopardscourier.com/tracking";

/**
 * A link to the courier's own website, or null. Made only from the courier
 * picked in admin: a typed name, or an order from before the list, gets none.
 */
export function trackingLink(
  courier: Courier | null | undefined,
  trackingNumber: string | null | undefined,
): TrackingLink | null {
  const number = trackingNumber?.trim();
  if (!number) return null;

  if (courier === "POSTEX") {
    const plain = PLAIN_TRACKING_NUMBER.test(number);
    return {
      label: "Track with PostEx",
      href: plain
        ? `${POSTEX_TRACKING_PAGE}?cn=${encodeURIComponent(number)}`
        : POSTEX_TRACKING_PAGE,
      includesNumber: plain,
    };
  }
  if (courier === "LEOPARDS") {
    return {
      label: "Track with Leopards",
      href: LEOPARDS_TRACKING_PAGE,
      includesNumber: false,
    };
  }
  return null;
}
