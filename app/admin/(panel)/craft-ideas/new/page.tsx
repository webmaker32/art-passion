import type { Metadata } from "next";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { CraftIdeaForm } from "@/components/admin/craft-idea-form";
import { requireAdmin } from "@/lib/admin-auth";
import { listIdeaProductChoices } from "@/lib/queries/admin-craft-ideas";

export const metadata: Metadata = {
  title: "New idea",
  robots: { index: false, follow: false },
};

// requireAdmin() reads the session cookie, so this page renders per request.
export const instant = false;

export default async function AdminNewCraftIdeaPage() {
  await requireAdmin();
  const products = await listIdeaProductChoices();

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="New idea"
        description="It starts as a draft. Save it first, then add the cover photo and publish."
      />
      <CraftIdeaForm idea={null} products={products} />
    </div>
  );
}
