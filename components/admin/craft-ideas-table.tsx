import Image from "next/image";
import Link from "next/link";
import { ExternalLink, Lightbulb } from "lucide-react";
import { TableCard } from "@/components/admin/admin-cards";
import { AdminEmptyState } from "@/components/admin/admin-empty-state";
import { CraftIdeaStatusBadge } from "@/components/admin/craft-idea-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { formatKarachiDate } from "@/lib/admin-datetime";
import { isUnoptimizedImageSrc } from "@/lib/image-src";
import type { AdminIdeaRow } from "@/lib/queries/admin-craft-ideas";

/** One list for every screen width: the actions wrap under the title on phones. */
export function CraftIdeasTable({ ideas }: { ideas: AdminIdeaRow[] }) {
  if (ideas.length === 0) {
    return (
      <TableCard>
        <AdminEmptyState
          action={
            <Link className={buttonVariants()} href="/admin/craft-ideas/new">
              Write your first idea
            </Link>
          }
          description="The Craft ideas links stay hidden in the shop until you publish one."
          icon={Lightbulb}
          title="No craft ideas yet"
        />
      </TableCard>
    );
  }

  return (
    <TableCard>
      <ul className="divide-y">
        {ideas.map((idea) => (
          <li
            className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4"
            key={idea.id}
          >
            <div className="bg-muted text-muted-foreground relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-[8px]">
              {idea.coverUrl ? (
                <Image
                  alt=""
                  className="object-cover"
                  fill
                  sizes="56px"
                  src={idea.coverUrl}
                  unoptimized={isUnoptimizedImageSrc(idea.coverUrl)}
                />
              ) : (
                <Lightbulb aria-hidden="true" className="size-5" />
              )}
            </div>
            <div className="min-w-0 flex-1 basis-48">
              <Link
                className="hover-fine:hover:underline inline-flex min-h-11 items-center rounded-sm font-semibold underline-offset-4 wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:min-h-0"
                href={`/admin/craft-ideas/${idea.id}`}
              >
                {idea.title}
              </Link>
              <p className="text-muted-foreground mt-0.5 text-[13px]">
                {idea.status === "PUBLISHED" && idea.publishedAt
                  ? `Published ${formatKarachiDate(idea.publishedAt)}`
                  : `Last changed ${formatKarachiDate(idea.updatedAt)}`}
                {" · "}
                {idea.productCount === 1
                  ? "1 linked product"
                  : `${idea.productCount} linked products`}
              </p>
            </div>
            <CraftIdeaStatusBadge status={idea.status} />
            <div className="flex items-center gap-2">
              <Link
                aria-label={`Edit ${idea.title}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
                href={`/admin/craft-ideas/${idea.id}`}
              >
                Edit
              </Link>
              {idea.status === "PUBLISHED" ? (
                <a
                  aria-label={`View ${idea.title} in the shop (opens in a new tab)`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                  href={`/craft-ideas/${idea.slug}`}
                  rel="noopener noreferrer"
                  target="_blank"
                >
                  View
                  <ExternalLink aria-hidden="true" />
                </a>
              ) : (
                <Link
                  aria-label={`Preview ${idea.title}`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                  href={`/admin/craft-ideas/${idea.id}/preview`}
                >
                  Preview
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
    </TableCard>
  );
}
