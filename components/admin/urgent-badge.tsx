import { TriangleAlert, Zap } from "lucide-react";
import { Chip } from "@/components/admin/chip";

/** The customer chose urgent delivery. Read from the saved order. */
export function UrgentBadge() {
  return (
    <Chip className="font-bold" tone="danger">
      <Zap aria-hidden="true" className="size-3.5" />
      Urgent
    </Chip>
  );
}

/** On unpaid urgent orders, so one is never shipped by mistake. */
export function UnpaidWarning() {
  return (
    <Chip className="font-bold" tone="warning">
      <TriangleAlert aria-hidden="true" className="size-3.5" />
      Not paid: do not ship
    </Chip>
  );
}
