import type { Metadata } from "next";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { CraftIdeasTable } from "@/components/admin/craft-ideas-table";
import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/lib/admin-auth";
import { listAdminIdeas } from "@/lib/queries/admin-craft-ideas";

export const metadata: Metadata = {
  title: "Craft ideas",
  robots: { index: false, follow: false },
};

// requireAdmin() reads the session cookie, so this page renders per request.
export const instant = false;

export default async function AdminCraftIdeasPage() {
  await requireAdmin();
  const ideas = await listAdminIdeas();

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Craft ideas"
        description="Short, helpful articles that bring people to the shop. Visitors only see published ideas."
        actions={
          <Link className={buttonVariants()} href="/admin/craft-ideas/new">
            + New idea
          </Link>
        }
      />
      <CraftIdeasTable ideas={ideas} />
    </div>
  );
}
