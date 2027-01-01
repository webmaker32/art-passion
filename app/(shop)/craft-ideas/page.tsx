import type { Metadata } from "next";
import { Lightbulb } from "lucide-react";
import { CtaLink } from "@/components/content/cta";
import { Container } from "@/components/storefront/container";
import { CraftIdeaGrid } from "@/components/storefront/craft-idea-card";
import { SectionHeading } from "@/components/storefront/section-heading";
import { getPublishedIdeas } from "@/lib/queries/craft-ideas";
import { shareMetadata } from "@/lib/seo/share-metadata";
import { siteConfig } from "@/lib/site-config";

const description =
  "Simple craft and gift ideas from Art Passion: short, friendly guides for play, making and giving, with handmade pieces to match.";

export async function generateMetadata(): Promise<Metadata> {
  const ideas = await getPublishedIdeas();
  return {
    title: "Craft ideas",
    description,
    alternates: { canonical: "/craft-ideas" },
    // Nothing for Google to show until the first idea is published.
    robots: ideas.length === 0 ? { index: false, follow: true } : undefined,
    ...shareMetadata({
      title: `Craft ideas | ${siteConfig.storeName}`,
      description,
      path: "/craft-ideas",
    }),
  };
}

export default async function CraftIdeasPage() {
  const ideas = await getPublishedIdeas();

  return (
    // Bottom padding keeps the last cards clear of the floating WhatsApp button.
    <Container className="pt-10 pb-28 lg:pt-14 lg:pb-32">
      <SectionHeading
        description="Short, friendly guides for playing, making and giving."
        eyebrow="From our craft table"
        level={1}
        title="Craft ideas"
      />
      {ideas.length > 0 ? (
        <>
          <h2 className="sr-only">All ideas</h2>
          <CraftIdeaGrid eagerFirst ideas={ideas} />
        </>
      ) : (
        <div className="border-silver-strong bg-muted/60 rounded-2xl border border-dashed px-6 py-12 text-center">
          <Lightbulb aria-hidden="true" className="text-gold-text mx-auto size-9" />
          <h2 className="font-heading mt-4 text-xl font-semibold">
            Our first ideas are on the way
          </h2>
          <p className="text-muted-foreground mx-auto mt-2 max-w-md">
            We are still writing them. Until then, have a look at what we make.
          </p>
          <CtaLink className="mt-5" href="/products">
            Explore the shop
          </CtaLink>
        </div>
      )}
    </Container>
  );
}
