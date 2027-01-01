"use client";

import { AdminRouteError } from "@/components/admin/admin-route-error";

export default function NewCraftIdeaError({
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
      what="the new idea form"
    />
  );
}
