import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/** One fact about a product or a craft idea, with a small gold icon. */
export function DetailCard({
  icon: Icon,
  title,
  children,
  headingLevel = 3,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className="border-silver bg-card shadow-soft rounded-2xl border p-5">
      <div className="flex items-center gap-2.5">
        <span className="bg-gold/20 text-gold-text dark:text-gold-light inline-flex size-9 shrink-0 items-center justify-center rounded-xl">
          <Icon aria-hidden="true" className="size-4.5" />
        </span>
        <Heading className="font-heading text-card-foreground text-base font-semibold">
          {title}
        </Heading>
      </div>
      <div className="text-muted-foreground mt-3 text-sm leading-relaxed wrap-anywhere">
        {children}
      </div>
    </div>
  );
}
