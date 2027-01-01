import type { Metadata } from "next";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { CraftIdeaForm } from "@/components/admin/craft-idea-form";
import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminIdea, listIdeaProductChoices } from "@/lib/queries/admin-craft-ideas";

export const metadata: Metadata = {
  title: "Edit idea",
  robots: { index: false, follow: false },
};

// requireAdmin() reads the session cookie, so this page renders per request.
export const instant = false;

export default async function AdminEditCraftIdeaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const [idea, products] = await Promise.all([getAdminIdea(id), listIdeaProductChoices()]);

  if (!idea) {
    return (
      <div className="space-y-4">
        <AdminPageHeader title="Idea not found" description="No idea matches this id." />
        <Link className={buttonVariants({ variant: "outline" })} href="/admin/craft-ideas">
          Back to craft ideas
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AdminPageHeader title="Edit idea" description={idea.title} />
      <CraftIdeaForm idea={idea} key={idea.id} products={products} />
    </div>
  );
}
