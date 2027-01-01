"use client";

import { AdminRouteError } from "@/components/admin/admin-route-error";

export default function CraftIdeaEditError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <AdminRouteError
      backHref="/admin/craft-ideas"
      backLabel="Back to craft ideas"
      retry={retry}
      what="this idea"
    />
  );
}
