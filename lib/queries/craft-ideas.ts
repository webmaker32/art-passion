import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { CATALOG_CACHE_TAG, CRAFT_IDEAS_CACHE_TAG } from "@/lib/catalog-cache";
import { slugSchema } from "@/lib/admin-product-schema";
import { readIdeaSections, type IdeaSection } from "@/lib/craft-idea-schema";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { productCardSelect, type ProductCardData } from "@/lib/queries/products";

/** Shop reads. Every query here asks for PUBLISHED ideas only. */

const ideaCardSelect = {
  id: true,
  title: true,
  slug: true,
  summary: true,
  coverUrl: true,
  ageRange: true,
  timeNeeded: true,
} satisfies Prisma.CraftIdeaSelect;

export type IdeaCardData = Prisma.CraftIdeaGetPayload<{ select: typeof ideaCardSelect }>;

export type IdeaDetailData = IdeaCardData & {
  coverAlt: string;
  sections: IdeaSection[];
  materials: string[];
  publishedAt: Date | null;
  updatedAt: Date;
  products: ProductCardData[];
};

const newestFirst = [
  { publishedAt: "desc" },
  { id: "desc" },
] satisfies Prisma.CraftIdeaOrderByWithRelationInput[];

/** All published ideas, or only the newest few. */
export async function getPublishedIdeas(take?: number): Promise<IdeaCardData[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CRAFT_IDEAS_CACHE_TAG);

  return prisma.craftIdea.findMany({
    where: { status: "PUBLISHED" },
    orderBy: newestFirst,
    ...(take ? { take } : {}),
    select: ideaCardSelect,
  });
}

/** Whether the menu and footer should link to Craft ideas. */
export async function hasPublishedIdeas(): Promise<boolean> {
  "use cache";
  cacheLife("hours");
  cacheTag(CRAFT_IDEAS_CACHE_TAG);

  const idea = await prisma.craftIdea.findFirst({
    where: { status: "PUBLISHED" },
    select: { id: true },
  });
  return idea !== null;
}

/**
 * For the header and footer, which are on every page: a failed lookup hides
 * the links and never takes the shop down.
 */
export async function showIdeaLinks(): Promise<boolean> {
  return hasPublishedIdeas().catch(() => {
    logger.warn("craft_ideas_unavailable");
    return false;
  });
}

/** The same for the ideas sections on the home and product pages. */
export async function ideasOrNone(ideas: Promise<IdeaCardData[]>): Promise<IdeaCardData[]> {
  return ideas.catch(() => {
    logger.warn("craft_ideas_unavailable");
    return [];
  });
}

export async function getIdeaBySlug(slug: string): Promise<IdeaDetailData | null> {
  "use cache";
  cacheLife("hours");
  // The linked product cards change with the catalogue too.
  cacheTag(CRAFT_IDEAS_CACHE_TAG, CATALOG_CACHE_TAG);

  // The address comes from the visitor: odd characters never reach the database.
  if (!slugSchema.safeParse(slug).success) return null;

  const idea = await prisma.craftIdea.findFirst({
    where: { slug, status: "PUBLISHED" },
    select: {
      ...ideaCardSelect,
      coverAlt: true,
      sections: true,
      materials: true,
      publishedAt: true,
      updatedAt: true,
      products: {
        where: { product: { status: "PUBLISHED" } },
        orderBy: { position: "asc" },
        select: { product: { select: productCardSelect } },
      },
    },
  });
  if (!idea) return null;
  return {
    ...idea,
    sections: readIdeaSections(idea.sections),
    products: idea.products.map(({ product }) => product),
  };
}

/** Published ideas that link to a product, newest first. */
export async function getIdeasForProduct(productId: string): Promise<IdeaCardData[]> {
  "use cache";
  cacheLife("hours");
  cacheTag(CRAFT_IDEAS_CACHE_TAG);

  return prisma.craftIdea.findMany({
    where: { status: "PUBLISHED", products: { some: { productId } } },
    orderBy: newestFirst,
    take: 3,
    select: ideaCardSelect,
  });
}

export async function getPublishedIdeaSlugs(): Promise<Array<{ slug: string }>> {
  return prisma.craftIdea.findMany({
    where: { status: "PUBLISHED" },
    select: { slug: true },
  });
}
