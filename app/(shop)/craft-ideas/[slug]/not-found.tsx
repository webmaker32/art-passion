import { Lightbulb } from "lucide-react";
import { CtaLink } from "@/components/content/cta";

export default function CraftIdeaNotFound() {
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-16 text-center sm:px-6 lg:py-24">
      <span className="bg-gold/20 text-gold-text dark:text-gold-light mx-auto inline-flex size-14 items-center justify-center rounded-2xl">
        <Lightbulb aria-hidden="true" className="size-6" />
      </span>
      <p className="text-gold-text mt-5 text-sm font-semibold tracking-wide uppercase">
        404
      </p>
      <h1 className="font-heading text-h1 mt-2 font-bold text-balance">
        This idea is not available
      </h1>
      <p className="text-muted-foreground mt-4 leading-7">
        The link may be out of date, or the idea may have been taken down.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <CtaLink href="/craft-ideas">See craft ideas</CtaLink>
        <CtaLink href="/products" variant="outline">
          Browse the shop
        </CtaLink>
      </div>
    </div>
  );
}
