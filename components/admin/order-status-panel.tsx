"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  cancelOrder,
  markOrderDelivered,
  markOrderPaid,
  markOrderProcessing,
  shipOrder,
  type StatusEmailNote,
} from "@/actions/admin-orders";
import {
  CourierFields,
  type CourierFieldValues,
} from "@/components/admin/courier-fields";
import type { DeliveryMethod, OrderStatus } from "@/generated/prisma/client";
import { allowedNextStatuses } from "@/lib/admin-order-status";
import { defaultCourier, DELIVERY_METHOD_LABELS } from "@/lib/delivery";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Action = "PAID" | "PROCESSING" | "SHIPPED" | "DELIVERED" | "CANCELLED";

const actionCopy: Record<Action, { title: string; description: string; cta: string }> = {
  PAID: {
    title: "Mark as paid",
    description: "Confirm you received the Easypaisa transfer for this order.",
    cta: "Mark paid",
  },
  PROCESSING: {
    title: "Start processing",
    description: "Move this order into packing so it can be shipped next.",
    cta: "Start processing",
  },
  SHIPPED: {
    title: "Mark as shipped",
    description: "Record the courier and tracking number for this order.",
    cta: "Mark shipped",
  },
  DELIVERED: {
    title: "Mark as delivered",
    description: "Confirm this order has been delivered to the customer.",
    cta: "Mark delivered",
  },
  CANCELLED: {
    title: "Cancel order",
    description: "Cancel this order. Stock for non-made-to-order items is restored once.",
    cta: "Cancel order",
  },
};

const labels: Record<Action, string> = {
  PAID: "Mark as paid",
  PROCESSING: "Start processing",
  SHIPPED: "Mark as shipped",
  DELIVERED: "Mark as delivered",
  CANCELLED: "Cancel order",
};

export function OrderStatusPanel({
  orderNumber,
  status,
  deliveryMethod,
  whatsappHref,
}: {
  orderNumber: string;
  status: OrderStatus;
  deliveryMethod: DeliveryMethod;
  /** Tells the customer about the current status, for when an email fails. */
  whatsappHref: string | null;
}) {
  const startingCourier: CourierFieldValues = {
    courier: defaultCourier(deliveryMethod),
    courierName: "",
    trackingNumber: "",
  };
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeAction, setActiveAction] = useState<Action | null>(null);
  const [paymentReference, setPaymentReference] = useState("");
  const [courier, setCourier] = useState(startingCourier);
  const [emailNote, setEmailNote] = useState<StatusEmailNote | null>(null);
  const [note, setNote] = useState("");

  const nextStatuses = allowedNextStatuses(status);
  const showRefundWarning =
    activeAction === "CANCELLED" &&
    (status === "PAID" || status === "PROCESSING");

  function openAction(action: Action) {
    setPaymentReference("");
    setCourier(startingCourier);
    setNote("");
    setActiveAction(action);
  }

  function runAction(action: Action) {
    startTransition(async () => {
      let result;
      try {
        if (action === "PAID") {
          result = await markOrderPaid({ orderNumber, paymentReference });
        } else if (action === "PROCESSING") {
          result = await markOrderProcessing({ orderNumber });
        } else if (action === "SHIPPED") {
          result = await shipOrder({ orderNumber, ...courier });
        } else if (action === "DELIVERED") {
          result = await markOrderDelivered({ orderNumber });
        } else {
          result = await cancelOrder({ orderNumber, note });
        }
      } catch {
        // The change may have been saved before the connection dropped.
        toast.error("Refresh the page and check the order before trying again.");
        return;
      }

      if (result.success) {
        toast.success(result.message);
        setEmailNote(result.email ?? null);
        setActiveAction(null);
        router.refresh();
      } else {
        toast.error(result.message);
      }
    });
  }

  // The live region stays mounted, so screen readers announce the note.
  const emailResult = (
    <div
      className={
        emailNote ? "bg-muted/60 w-full space-y-2 rounded-lg p-3 text-sm" : ""
      }
      key="email-result"
    >
      <p role="status">{emailNote?.text}</p>
      {emailNote?.offerWhatsApp && whatsappHref && (
        <a
          className={buttonVariants({
            variant: "outline",
            className: "min-h-11",
          })}
          href={whatsappHref}
          rel="noopener noreferrer"
          target="_blank"
        >
          Message customer on WhatsApp
        </a>
      )}
    </div>
  );

  return (
    <div className="flex flex-wrap gap-2">
      {nextStatuses.length === 0 && (
        <p className="text-muted-foreground text-sm">
          No further status changes are available for this order.
        </p>
      )}
      {nextStatuses.map((next) => {
        const action = next as Action;
        const isDanger = action === "CANCELLED";
        return (
          <Button
            disabled={isPending}
            key={action}
            onClick={() => openAction(action)}
            type="button"
            variant={isDanger ? "destructive" : "default"}
          >
            {labels[action]}
          </Button>
        );
      })}

      <Dialog
        onOpenChange={(open) => {
          if (!open) setActiveAction(null);
        }}
        open={activeAction !== null}
      >
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
          {activeAction && (
            <>
              <DialogHeader>
                <DialogTitle>{actionCopy[activeAction].title}</DialogTitle>
                <DialogDescription>
                  {actionCopy[activeAction].description}
                </DialogDescription>
              </DialogHeader>

              {showRefundWarning && (
                <p className="bg-destructive/10 text-destructive rounded-lg p-3 text-sm">
                  This order is already <strong>paid</strong>. Cancelling does not
                  refund the customer automatically — you must send the refund
                  manually via Easypaisa. Use the note below to record the refund
                  reference.
                </p>
              )}

              {activeAction === "PAID" && (
                <div className="space-y-2">
                  <Label htmlFor="payment-reference">
                    Payment reference <span className="text-muted-foreground">(optional)</span>
                  </Label>
                  <Input
                    className="h-11"
                    id="payment-reference"
                    onChange={(event) => setPaymentReference(event.target.value)}
                    placeholder="Easypaisa transaction ID"
                    value={paymentReference}
                  />
                </div>
              )}

              {activeAction === "SHIPPED" && (
                <div className="space-y-4">
                  <CourierFields
                    idPrefix="ship"
                    onChange={setCourier}
                    values={courier}
                  />
                  {courier.courier !== defaultCourier(deliveryMethod) && (
                    <p className="bg-status-pending/12 rounded-lg p-3 text-sm">
                      The customer chose{" "}
                      {DELIVERY_METHOD_LABELS[deliveryMethod]}. Check the
                      courier before you continue.
                    </p>
                  )}
                  <p className="text-muted-foreground text-sm">
                    {courier.trackingNumber.trim()
                      ? "The customer is emailed once, now, with these details."
                      : "The customer is emailed once, now. Without a tracking number, the email will not have one."}
                  </p>
                </div>
              )}

              {activeAction === "CANCELLED" && (
                <div className="space-y-2">
                  <Label htmlFor="cancel-note">
                    Note <span className="text-muted-foreground">(optional{showRefundWarning ? " — refund reference" : ""})</span>
                  </Label>
                  <Input
                    className="h-11"
                    id="cancel-note"
                    onChange={(event) => setNote(event.target.value)}
                    placeholder={showRefundWarning ? "Easypaisa refund reference" : "Reason for cancellation"}
                    value={note}
                  />
                </div>
              )}

              <DialogFooter>
                <DialogClose render={<Button disabled={isPending} variant="outline" />}>
                  Back
                </DialogClose>
                <Button
                  disabled={isPending}
                  onClick={() => runAction(activeAction)}
                  type="button"
                  variant={activeAction === "CANCELLED" ? "destructive" : "default"}
                >
                  {isPending ? "Working…" : actionCopy[activeAction].cta}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
      {emailResult}
    </div>
  );
}
