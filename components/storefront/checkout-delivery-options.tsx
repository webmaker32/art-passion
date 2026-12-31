import { useSyncExternalStore } from "react";
import type { DeliveryMethod } from "@/generated/prisma/client";
import { DELIVERY_METHOD_LABELS } from "@/lib/delivery";
import { formatPrice } from "@/lib/format";

export type DeliveryOptions = {
  /** Whole rupees for this cart; 0 means free. */
  standardFee: number;
  standardTiming: string;
  freeDeliveryThreshold: number;
  urgentFee: number;
  urgentTiming: string;
  hasMadeToOrder: boolean;
};

const noSubscription = () => () => undefined;

/** Standard or urgent delivery. Shown only while urgent delivery is on. */
export function CheckoutDeliveryOptions({
  options,
  value,
  onChange,
  disabled,
  error,
}: {
  options: DeliveryOptions;
  value: DeliveryMethod;
  onChange: (value: DeliveryMethod) => void;
  disabled: boolean;
  error?: string;
}) {
  // A tap before the page is ready would tick the radio without telling the
  // form, so the order would stay standard. Wait until the page is ready.
  const ready = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const threshold = formatPrice(options.freeDeliveryThreshold);
  const choices: Array<{
    method: DeliveryMethod;
    price: string;
    timing: string;
    note: string;
  }> = [
    {
      method: "STANDARD",
      price: options.standardFee ? formatPrice(options.standardFee) : "Free",
      timing: options.standardTiming,
      note: `Free on orders of ${threshold} or more.`,
    },
    {
      method: "URGENT",
      price: formatPrice(options.urgentFee),
      timing: `${options.urgentTiming}. This does not include making or packing time.`,
      note: `This is the full delivery fee. It is also charged on orders of ${threshold} or more.`,
    },
  ];

  return (
    <fieldset
      aria-describedby={error ? "deliveryMethod-error" : undefined}
      className="mt-5"
      disabled={disabled || !ready}
    >
      <legend className="mb-2 text-sm font-medium">Delivery method</legend>
      <div className="grid gap-3">
        {choices.map(({ method, price, timing, note }) => (
          <label
            className="border-input hover-fine:hover:border-gold has-checked:border-gold has-checked:bg-gold/10 has-focus-visible:outline-ring flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-disabled:cursor-not-allowed has-disabled:opacity-60"
            key={method}
          >
            <input
              aria-describedby={`delivery-${method}-details`}
              aria-labelledby={`delivery-${method}-name`}
              autoComplete="off"
              checked={value === method}
              className="accent-brand dark:accent-gold-light mt-1 size-4 shrink-0 focus-visible:outline-none!"
              name="deliveryMethod"
              onChange={() => onChange(method)}
              type="radio"
              value={method}
            />
            <span className="min-w-0 flex-1">
              <span
                className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm font-semibold"
                id={`delivery-${method}-name`}
              >
                <span>{DELIVERY_METHOD_LABELS[method]}</span>
                <span>{price}</span>
              </span>
              <span
                className="text-muted-foreground mt-1 block text-sm leading-6"
                id={`delivery-${method}-details`}
              >
                {timing} {note}
              </span>
            </span>
          </label>
        ))}
      </div>
      {options.hasMadeToOrder && (
        <p className="text-muted-foreground mt-3 text-sm leading-6">
          Your cart has a made-to-order item. Its making time still applies.
          Urgent delivery only makes the delivery faster, after the item is
          ready.
        </p>
      )}
      {error && (
        <p
          className="text-destructive mt-2 text-sm"
          id="deliveryMethod-error"
          role="alert"
        >
          {error}
        </p>
      )}
    </fieldset>
  );
}
