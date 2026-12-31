import { ExternalLink } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import type { Courier } from "@/generated/prisma/client";
import { trackingLink } from "@/lib/delivery";

/**
 * Courier, tracking number and the courier's own tracking link. Shared by the
 * order page, the account order page, Track order and the admin order page.
 *
 * The link never carries an order address or token: noreferrer also hides the
 * page the customer came from.
 */
export function OrderTracking({
  courier,
  courierName,
  trackingNumber,
}: {
  courier: Courier | null;
  courierName: string | null;
  trackingNumber: string | null;
}) {
  if (!courierName && !trackingNumber) return null;
  const link = trackingLink(courier, trackingNumber);

  return (
    <div className="space-y-2 text-sm leading-6">
      {courierName && <p className="break-words">Courier: {courierName}</p>}
      {trackingNumber && (
        <p className="break-all">Tracking number: {trackingNumber}</p>
      )}
      {link && !link.includesNumber && (
        <p className="text-muted-foreground">
          Copy the number, then paste it on the courier&apos;s page.
        </p>
      )}
      {trackingNumber && (
        <div className="flex flex-wrap items-center gap-2">
          <CopyButton label="Copy tracking number" text={trackingNumber} />
          {link && (
            <a
              className={buttonVariants({ className: "min-h-11" })}
              href={link.href}
              rel="noopener noreferrer"
              target="_blank"
            >
              {link.label}
              <ExternalLink aria-hidden="true" className="size-4" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}
