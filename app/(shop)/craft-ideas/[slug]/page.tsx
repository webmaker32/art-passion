import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/seo/JsonLd";
import { Breadcrumb } from "@/components/storefront/breadcrumb";
import { Container } from "@/components/storefront/container";
import { CraftIdeaArticle } from "@/components/storefront/craft-idea-article";
import { getIdeaBySlug, getPublishedIdeaSlugs } from "@/lib/queries/craft-ideas";
import { buildArticleJsonLd, buildBreadcrumbJsonLd } from "@/lib/seo/json-ld";
import { pickShareImage, shareMetadata } from "@/lib/seo/share-metadata";
import { siteConfig } from "@/lib/site-config";

export async function generateStaticParams() {
  const slugs = await getPublishedIdeaSlugs();
  // Cache Components needs at least one param; see the product page.
  return slugs.length > 0 ? slugs : [{ slug: "__placeholder__" }];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const idea = await getIdeaBySlug(slug);
  // Drafts and unknown addresses render not-found.tsx; Next adds noindex.
  if (!idea) notFound();

  const path = `/craft-ideas/${idea.slug}`;
  return {
    title: idea.title,
    description: idea.summary,
    alternates: { canonical: path },
    ...shareMetadata({
      title: `${idea.title} | ${siteConfig.storeName}`,
      description: idea.summary,
      path,
      article: {
        publishedTime: idea.publishedAt?.toISOString(),
        modifiedTime: idea.updatedAt.toISOString(),
      },
      image: pickShareImage(
        idea.coverUrl ? [{ url: idea.coverUrl, alt: idea.coverAlt }] : [],
        idea.title,
      ),
    }),
  };
}

export default async function CraftIdeaPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const idea = await getIdeaBySlug(slug);
  if (!idea) notFound();

  const breadcrumbItems = [
    { name: "Home", path: "/" },
    { name: "Craft ideas", path: "/craft-ideas" },
    { name: idea.title, path: `/craft-ideas/${idea.slug}` },
  ];

  return (
    <Container className="py-8 lg:py-12">
      <JsonLd data={buildArticleJsonLd(idea)} />
      <JsonLd data={buildBreadcrumbJsonLd(breadcrumbItems)} />
      <div className="mx-auto max-w-3xl">
        <Breadcrumb items={breadcrumbItems} />
      </div>
      <CraftIdeaArticle idea={idea} />
    </Container>
  );
}
