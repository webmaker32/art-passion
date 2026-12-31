"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { correctTracking } from "@/actions/admin-orders";
import {
  CourierFields,
  type CourierFieldValues,
} from "@/components/admin/courier-fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Fixes the courier or tracking number of an order that is already shipped. */
export function TrackingCorrection({
  orderNumber,
  current,
}: {
  orderNumber: string;
  current: CourierFieldValues;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(current);

  function save() {
    startTransition(async () => {
      try {
        const result = await correctTracking({ orderNumber, ...values });
        if (result.success) {
          toast.success(result.message);
          setOpen(false);
          router.refresh();
        } else {
          toast.error(result.message);
        }
      } catch {
        toast.error("Could not save. Refresh the page and check the order.");
      }
    });
  }

  return (
    <>
      <Button
        className="mt-3 min-h-11"
        onClick={() => {
          setValues(current);
          setOpen(true);
        }}
        type="button"
        variant="outline"
      >
        Correct tracking details
      </Button>
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Correct tracking details</DialogTitle>
            <DialogDescription>
              The order status stays the same and no email is sent. Tell the
              customer yourself if they need the new number.
            </DialogDescription>
          </DialogHeader>
          <CourierFields
            idPrefix="correct"
            onChange={setValues}
            values={values}
          />
          <DialogFooter>
            <DialogClose
              render={<Button disabled={isPending} variant="outline" />}
            >
              Back
            </DialogClose>
            <Button disabled={isPending} onClick={save} type="button">
              {isPending ? "Saving…" : "Save correction"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
