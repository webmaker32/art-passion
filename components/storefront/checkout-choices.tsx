"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { DeliveryMethod } from "@/generated/prisma/client";
import { deliveryRowLabel } from "@/lib/delivery";
import { formatPrice } from "@/lib/format";

/**
 * Shares the gift wrapping and delivery choices between the checkout form and
 * the order summaries (mobile panel and desktop aside), so the totals update
 * at once. Display only: the server works out every fee again when the order
 * is placed and never trusts a client amount.
 */
type CheckoutChoicesState = {
  giftWrapFee: number;
  giftWrap: boolean;
  setGiftWrap: (value: boolean) => void;
  standardFee: number;
  /** Null while urgent delivery is switched off. */
  urgentFee: number | null;
  deliveryMethod: DeliveryMethod;
  setDeliveryMethod: (value: DeliveryMethod) => void;
  /** True once the customer has changed a choice. */
  changed: boolean;
};

const CheckoutChoicesContext = createContext<CheckoutChoicesState | null>(null);

export function CheckoutChoicesProvider({
  giftWrapFee,
  standardFee,
  urgentFee,
  children,
}: {
  giftWrapFee: number;
  standardFee: number;
  urgentFee: number | null;
  children: ReactNode;
}) {
  const [giftWrap, setGiftWrap] = useState(false);
  const [deliveryMethod, setDeliveryMethod] =
    useState<DeliveryMethod>("STANDARD");
  const [changed, setChanged] = useState(false);
  return (
    <CheckoutChoicesContext.Provider
      value={{
        giftWrapFee,
        giftWrap,
        setGiftWrap: (value) => {
          setChanged(true);
          setGiftWrap(value);
        },
        standardFee,
        urgentFee,
        deliveryMethod,
        setDeliveryMethod: (value) => {
          setChanged(true);
          setDeliveryMethod(value);
        },
        changed,
      }}
    >
      {children}
    </CheckoutChoicesContext.Provider>
  );
}

/** Outside a provider (for example, in isolated tests) nothing is shared. */
export function useCheckoutChoices(): CheckoutChoicesState | null {
  return useContext(CheckoutChoicesContext);
}

function useSummaryFees() {
  const state = useCheckoutChoices();
  if (!state) {
    throw new Error("The checkout summary needs CheckoutChoicesProvider.");
  }
  const urgent = state.deliveryMethod === "URGENT" && state.urgentFee !== null;
  return {
    changed: state.changed,
    urgent,
    delivery: urgent ? (state.urgentFee ?? 0) : state.standardFee,
    wrap: state.giftWrap ? state.giftWrapFee : 0,
  };
}

/** The delivery, gift wrap (when chosen) and total rows of an order summary. */
export function CheckoutTotalRows({ subtotal }: { subtotal: number }) {
  const { urgent, delivery, wrap } = useSummaryFees();
  return (
    <>
      <div className="flex justify-between gap-4">
        <dt className="text-muted-foreground">
          {deliveryRowLabel(urgent ? "URGENT" : "STANDARD")}
        </dt>
        <dd className="shrink-0 font-semibold">
          {delivery ? formatPrice(delivery) : "Free"}
        </dd>
      </div>
      {wrap > 0 && (
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Gift wrapping</dt>
          <dd className="font-semibold">{formatPrice(wrap)}</dd>
        </div>
      )}
      <div className="border-silver flex justify-between gap-4 border-t pt-3 text-base font-bold">
        <dt>Total</dt>
        <dd>{formatPrice(subtotal + delivery + wrap)}</dd>
      </div>
    </>
  );
}

/** The total shown in the collapsed mobile summary heading. */
export function CheckoutTotalAmount({ subtotal }: { subtotal: number }) {
  const { delivery, wrap } = useSummaryFees();
  return <>{formatPrice(subtotal + delivery + wrap)}</>;
}

/**
 * Reads the new total out once. The visible totals are not live, because one
 * of them sits in a closed panel on phones. Render this once per page.
 */
export function CheckoutTotalAnnouncement({ subtotal }: { subtotal: number }) {
  const { changed, urgent, delivery, wrap } = useSummaryFees();
  return (
    <p className="sr-only" role="status">
      {changed &&
        `Total ${formatPrice(subtotal + delivery + wrap)}, ${urgent ? "urgent" : "standard"} delivery`}
    </p>
  );
}

/** Shown under the free delivery bar, which always describes standard delivery. */
export function StandardOnlyNote() {
  const { urgent } = useSummaryFees();
  if (!urgent) return null;
  return (
    <p className="text-muted-foreground text-xs leading-5">
      Free delivery is for standard delivery only. You chose urgent delivery,
      so its full fee applies.
    </p>
  );
}
