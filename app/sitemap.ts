import type { MetadataRoute } from "next";
import { prisma } from "@/lib/db";
import { buildSitemapEntries } from "@/lib/seo/sitemap-entries";
import { logger } from "@/lib/logger";

/**
 * Public pages only. Published products keep their real updatedAt; if the
 * database cannot be reached the static pages are still published, so a build
 * never fails just because Neon is unavailable.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  try {
    const [categories, products, ideas] = await Promise.all([
      prisma.category.findMany({
        where: { products: { some: { status: "PUBLISHED" } } },
        select: { slug: true },
      }),
      prisma.product.findMany({
        where: { status: "PUBLISHED" },
        select: { slug: true, updatedAt: true },
      }),
      // Ideas are an extra: without them the products must still be listed.
      prisma.craftIdea
        .findMany({
          where: { status: "PUBLISHED" },
          select: { slug: true, updatedAt: true },
        })
        .catch(() => {
          logger.warn("craft_ideas_unavailable");
          return [];
        }),
    ]);

    return buildSitemapEntries({ categories, products, ideas });
  } catch {
    logger.warn("sitemap_failed");

    return buildSitemapEntries({ categories: [], products: [] });
  }
}
