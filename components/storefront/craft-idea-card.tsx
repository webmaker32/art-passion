import Image from "next/image";
import Link from "next/link";
import { Lightbulb } from "lucide-react";
import { ScrollReveal } from "@/components/storefront/scroll-reveal";
import { isUnoptimizedImageSrc } from "@/lib/image-src";
import type { IdeaCardData } from "@/lib/queries/craft-ideas";

/** Same look as a product card, with a wide photo and a summary. */
function CraftIdeaCard({ idea, eager }: { idea: IdeaCardData; eager: boolean }) {
  const details = [idea.ageRange, idea.timeNeeded].filter(Boolean).join(" · ");

  return (
    <ScrollReveal className="h-full">
      <article className="group border-silver bg-card shadow-card motion-safe:lift hover-fine:hover:border-brand-gold focus-within:border-brand-gold h-full rounded-2xl border">
        {/* The photo has empty alt so the title is not read twice. */}
        <Link
          aria-describedby={`idea-${idea.id}-summary`}
          aria-labelledby={`idea-${idea.id}-title`}
          className="flex h-full flex-col rounded-2xl"
          href={`/craft-ideas/${idea.slug}`}
        >
          <div className="bg-muted text-gold-text relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-t-2xl">
            {idea.coverUrl ? (
              <Image
                alt=""
                className="image-zoom object-cover"
                fetchPriority={eager ? "high" : undefined}
                fill
                loading={eager ? "eager" : "lazy"}
                sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 33vw"
                src={idea.coverUrl}
                unoptimized={isUnoptimizedImageSrc(idea.coverUrl)}
              />
            ) : (
              <Lightbulb aria-hidden="true" className="size-9" />
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col p-5">
            <h3
              className="font-heading text-card-foreground line-clamp-2 text-lg leading-snug font-semibold wrap-anywhere"
              id={`idea-${idea.id}-title`}
            >
              {idea.title}
            </h3>
            <p
              className="text-muted-foreground mt-2 line-clamp-3 text-sm leading-relaxed wrap-anywhere"
              id={`idea-${idea.id}-summary`}
            >
              {idea.summary}
            </p>
            {details && (
              <p className="text-gold-text mt-auto pt-4 text-xs font-semibold wrap-anywhere">
                {details}
              </p>
            )}
          </div>
        </Link>
      </article>
    </ScrollReveal>
  );
}

export function CraftIdeaGrid({
  ideas,
  eagerFirst = false,
}: {
  ideas: IdeaCardData[];
  /** For a grid at the top of its page: loads the first photo at once. */
  eagerFirst?: boolean;
}) {
  return (
    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {ideas.map((idea, index) => (
        <li className="min-w-0" key={idea.id}>
          <CraftIdeaCard eager={eagerFirst && index === 0} idea={idea} />
        </li>
      ))}
    </ul>
  );
}
