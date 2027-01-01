import type { CraftIdeaStatus } from "@/generated/prisma/client";
import { StatusPill } from "@/components/admin/status-pill";

export function CraftIdeaStatusBadge({ status }: { status: CraftIdeaStatus }) {
  return status === "PUBLISHED" ? (
    <StatusPill label="Published" tone="delivered" />
  ) : (
    <StatusPill label="Draft" tone="refunded" />
  );
}
