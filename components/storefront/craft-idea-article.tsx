import Image from "next/image";
import { Baby, Check, Clock, Layers } from "lucide-react";
import { CtaLink } from "@/components/content/cta";
import { DetailCard } from "@/components/storefront/detail-card";
import { ProductGrid } from "@/components/storefront/product-grid";
import { SectionHeading } from "@/components/storefront/section-heading";
import type { IdeaSection } from "@/lib/craft-idea-schema";
import { formatOrderDate, isoDate } from "@/lib/customer-dates";
import { isUnoptimizedImageSrc } from "@/lib/image-src";
import type { ProductCardData } from "@/lib/queries/products";

/**
 * One idea, used by the shop page and by the admin preview so both look the
 * same. Everything is shown as plain text.
 */
export function CraftIdeaArticle({
  idea,
}: {
  idea: {
    title: string;
    summary: string;
    sections: IdeaSection[];
    coverUrl: string | null;
    coverAlt: string;
    ageRange: string | null;
    timeNeeded: string | null;
    materials: string[];
    publishedAt: Date | null;
    products: ProductCardData[];
  };
}) {
  const hasDetails = idea.ageRange || idea.timeNeeded || idea.materials.length > 0;

  return (
    <>
      <article className="mx-auto max-w-3xl">
        <h1 className="font-heading text-foreground text-h1 font-bold text-balance wrap-anywhere">
          {idea.title}
        </h1>
        {idea.summary && (
          <p className="text-muted-foreground mt-4 text-lg leading-8 wrap-anywhere">
            {idea.summary}
          </p>
        )}
        {idea.publishedAt && (
          <p className="text-muted-foreground mt-3 text-sm">
            <time dateTime={isoDate(idea.publishedAt)}>
              {formatOrderDate(idea.publishedAt)}
            </time>
          </p>
        )}

        {idea.coverUrl && (
          <div className="bg-muted relative mt-6 aspect-[4/3] overflow-hidden rounded-2xl sm:aspect-[16/9]">
            <Image
              alt={idea.coverAlt}
              className="object-cover"
              fill
              preload
              sizes="(max-width: 768px) 100vw, 768px"
              src={idea.coverUrl}
              unoptimized={isUnoptimizedImageSrc(idea.coverUrl)}
            />
          </div>
        )}

        {hasDetails && (
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {idea.ageRange && (
              <DetailCard headingLevel={2} icon={Baby} title="Age range">
                {idea.ageRange}
              </DetailCard>
            )}
            {idea.timeNeeded && (
              <DetailCard headingLevel={2} icon={Clock} title="Time needed">
                {idea.timeNeeded}
              </DetailCard>
            )}
            {idea.materials.length > 0 && (
              <div className="sm:col-span-2">
                <DetailCard headingLevel={2} icon={Layers} title="What you need">
                  <ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                    {idea.materials.map((material, index) => (
                      <li className="flex gap-2" key={index}>
                        <Check
                          aria-hidden="true"
                          className="text-brand dark:text-gold-light mt-0.5 size-4 shrink-0"
                        />
                        <span className="min-w-0">{material}</span>
                      </li>
                    ))}
                  </ul>
                </DetailCard>
              </div>
            )}
          </div>
        )}

        <div className="mt-10 space-y-8">
          {idea.sections.map((section, index) => (
            <section key={index}>
              {section.heading && (
                <h2 className="font-heading text-foreground mb-3 text-2xl font-semibold text-balance wrap-anywhere">
                  {section.heading}
                </h2>
              )}
              <p className="text-muted-foreground leading-8 wrap-anywhere whitespace-pre-line">
                {section.text}
              </p>
            </section>
          ))}
        </div>
      </article>

      {idea.products.length > 0 && (
        <section className="border-silver mt-14 border-t pt-10">
          <SectionHeading
            description="Handmade pieces that go well with this idea."
            href="/products"
            linkLabel="Shop all"
            title="From our shop"
          />
          <ProductGrid products={idea.products} />
        </section>
      )}

      <section className="border-silver bg-muted/60 mx-auto mt-14 max-w-3xl rounded-2xl border px-6 py-8 text-center">
        <h2 className="font-heading text-foreground text-2xl font-semibold text-balance">
          Would you like something made for you?
        </h2>
        <p className="text-muted-foreground mx-auto mt-3 max-w-xl leading-relaxed">
          Tell us what you have in mind and we will see what we can make.
        </p>
        <CtaLink className="mt-5" href="/custom-order">
          Request a custom order
        </CtaLink>
      </section>
    </>
  );
}
