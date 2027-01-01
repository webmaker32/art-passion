"use client";

import { AdminRouteError } from "@/components/admin/admin-route-error";

export default function CraftIdeasError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <AdminRouteError
      backHref="/admin"
      backLabel="Back to dashboard"
      retry={retry}
      what="your craft ideas"
    />
  );
}
