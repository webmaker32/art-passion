import "server-only";

import type { CraftIdeaStatus, ProductStatus } from "@/generated/prisma/client";
import { readIdeaSections, type IdeaCover, type IdeaSection } from "@/lib/craft-idea-schema";
import { prisma } from "@/lib/db";
import { productCardSelect, type ProductCardData } from "@/lib/queries/products";

/** Admin reads: drafts included. Never import this from a shop page. */

export type AdminIdeaRow = {
  id: string;
  title: string;
  slug: string;
  status: CraftIdeaStatus;
  publishedAt: Date | null;
  updatedAt: Date;
  coverUrl: string | null;
  productCount: number;
};

export async function listAdminIdeas(): Promise<AdminIdeaRow[]> {
  const ideas = await prisma.craftIdea.findMany({
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    select: {
      id: true,
      title: true,
      slug: true,
      status: true,
      publishedAt: true,
      updatedAt: true,
      coverUrl: true,
      _count: { select: { products: true } },
    },
  });
  return ideas.map(({ _count, ...idea }) => ({ ...idea, productCount: _count.products }));
}

export type AdminIdeaEdit = {
  id: string;
  title: string;
  slug: string;
  summary: string;
  sections: IdeaSection[];
  status: CraftIdeaStatus;
  /** True once the idea has been public: its web address can no longer change. */
  slugLocked: boolean;
  cover: IdeaCover | null;
  ageRange: string;
  timeNeeded: string;
  materials: string[];
  productIds: string[];
};

export async function getAdminIdea(id: string): Promise<AdminIdeaEdit | null> {
  const idea = await prisma.craftIdea.findUnique({
    where: { id },
    include: { products: { orderBy: { position: "asc" }, select: { productId: true } } },
  });
  if (!idea) return null;
  return {
    id: idea.id,
    title: idea.title,
    slug: idea.slug,
    summary: idea.summary,
    sections: readIdeaSections(idea.sections),
    status: idea.status,
    slugLocked: idea.publishedAt !== null,
    cover: idea.coverUrl ? { url: idea.coverUrl, alt: idea.coverAlt } : null,
    ageRange: idea.ageRange ?? "",
    timeNeeded: idea.timeNeeded ?? "",
    materials: idea.materials,
    productIds: idea.products.map(({ productId }) => productId),
  };
}

/** The idea as a visitor would see it, drafts included. Admin preview only. */
export async function getAdminIdeaPreview(id: string) {
  const idea = await prisma.craftIdea.findUnique({
    where: { id },
    include: {
      products: {
        where: { product: { status: "PUBLISHED" } },
        orderBy: { position: "asc" },
        select: { product: { select: productCardSelect } },
      },
    },
  });
  if (!idea) return null;
  const products: ProductCardData[] = idea.products.map(({ product }) => product);
  return { ...idea, sections: readIdeaSections(idea.sections), products };
}

export type IdeaProductChoice = { id: string; title: string; status: ProductStatus };

export async function listIdeaProductChoices(): Promise<IdeaProductChoice[]> {
  return prisma.product.findMany({
    orderBy: [{ title: "asc" }, { id: "asc" }],
    select: { id: true, title: true, status: true },
  });
}
