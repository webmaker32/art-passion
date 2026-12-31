"use client";

import { AdminInput, AdminSelect } from "@/components/admin/admin-controls";
import { Label } from "@/components/ui/label";
import type { Courier } from "@/generated/prisma/client";
import { COURIER_NAMES } from "@/lib/delivery";

export type CourierFieldValues = {
  courier: Courier;
  /** Used only when the courier is Other. */
  courierName: string;
  trackingNumber: string;
};

/** The courier list, the name for "Other", and the tracking number. */
export function CourierFields({
  idPrefix,
  values,
  onChange,
}: {
  idPrefix: string;
  values: CourierFieldValues;
  onChange: (values: CourierFieldValues) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-courier`}>Courier</Label>
        <AdminSelect
          id={`${idPrefix}-courier`}
          onChange={(event) =>
            onChange({ ...values, courier: event.target.value as Courier })
          }
          value={values.courier}
        >
          <option value="POSTEX">{COURIER_NAMES.POSTEX}</option>
          <option value="LEOPARDS">{COURIER_NAMES.LEOPARDS}</option>
          <option value="OTHER">Other (type a name)</option>
        </AdminSelect>
      </div>
      {values.courier === "OTHER" && (
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-courier-name`}>Courier name</Label>
          <AdminInput
            id={`${idPrefix}-courier-name`}
            maxLength={120}
            onChange={(event) =>
              onChange({ ...values, courierName: event.target.value })
            }
            placeholder="e.g. TCS"
            value={values.courierName}
          />
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-tracking-number`}>
          Tracking number{" "}
          <span className="text-muted-foreground">(optional)</span>
        </Label>
        <AdminInput
          id={`${idPrefix}-tracking-number`}
          maxLength={120}
          onChange={(event) =>
            onChange({ ...values, trackingNumber: event.target.value })
          }
          placeholder="Tracking number"
          value={values.trackingNumber}
        />
      </div>
    </div>
  );
}
