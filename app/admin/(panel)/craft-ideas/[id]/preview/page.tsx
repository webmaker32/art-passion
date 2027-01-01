import type { Metadata } from "next";
import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { CraftIdeaArticle } from "@/components/storefront/craft-idea-article";
import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/lib/admin-auth";
import { getAdminIdeaPreview } from "@/lib/queries/admin-craft-ideas";

export const metadata: Metadata = {
  title: "Preview idea",
  robots: { index: false, follow: false },
};

// requireAdmin() reads the session cookie, so this page renders per request.
export const instant = false;

export default async function AdminCraftIdeaPreviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const idea = await getAdminIdeaPreview(id);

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
      <div className="border-gold/50 bg-gold/10 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border px-4 py-3">
        <p className="text-sm">
          <strong className="font-semibold">Preview.</strong>{" "}
          {idea.status === "PUBLISHED"
            ? "This idea is published, so visitors can see it."
            : "This idea is a draft. Only you can see this page."}{" "}
          Shows the last saved version.
        </p>
        <Link
          className={buttonVariants({ variant: "outline" })}
          href={`/admin/craft-ideas/${idea.id}`}
        >
          Back to editing
        </Link>
      </div>
      <div className="bg-background rounded-[12px] border p-4 sm:p-8">
        <CraftIdeaArticle idea={idea} />
      </div>
    </div>
  );
}
