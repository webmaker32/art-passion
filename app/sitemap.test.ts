import { beforeEach, describe, expect, it, vi } from "vitest";

const { findCategories, findIdeas, findProducts } = vi.hoisted(() => ({
  findCategories: vi.fn(),
  findIdeas: vi.fn(),
  findProducts: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    category: { findMany: findCategories },
    product: { findMany: findProducts },
    craftIdea: { findMany: findIdeas },
  },
}));

import sitemap from "@/app/sitemap";

beforeEach(() => {
  vi.clearAllMocks();
  findProducts.mockResolvedValue([]);
  findIdeas.mockResolvedValue([]);
});

describe("sitemap craft ideas", () => {
  const ideaEntries = async () =>
    (await sitemap()).filter(({ url }) => url.includes("/craft-ideas"));

  beforeEach(() => {
    findCategories.mockResolvedValue([]);
  });

  it("lists the page and each idea once one is published", async () => {
    const updatedAt = new Date("2026-12-20T10:00:00.000Z");
    findIdeas.mockResolvedValue([{ slug: "felt-play", updatedAt }]);

    expect(await ideaEntries()).toEqual([
      expect.objectContaining({ url: "http://localhost:3000/craft-ideas" }),
      expect.objectContaining({
        url: "http://localhost:3000/craft-ideas/felt-play",
        lastModified: updatedAt,
      }),
    ]);
    expect(findIdeas).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: "PUBLISHED" } }),
    );
  });

  it("leaves the page out while nothing is published", async () => {
    expect(await ideaEntries()).toEqual([]);
  });

  it("still lists products and categories when the ideas cannot be loaded", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    findIdeas.mockRejectedValue(new Error("database down"));
    findCategories.mockResolvedValue([{ slug: "wall-art" }]);
    findProducts.mockResolvedValue([{ slug: "felt-book", updatedAt: new Date() }]);

    const urls = (await sitemap()).map(({ url }) => url);
    expect(urls).toContain("http://localhost:3000/products/felt-book");
    expect(urls).toContain("http://localhost:3000/categories/wall-art");
    expect(urls.some((url) => url.includes("/craft-ideas"))).toBe(false);
    warn.mockRestore();
  });
});

describe("sitemap categories", () => {
  it("lists a new category once it has a published product", async () => {
    findCategories.mockResolvedValue([{ slug: "wall-art" }]);

    const urls = (await sitemap()).map(({ url }) => url);

    expect(urls).toContain("http://localhost:3000/categories/wall-art");
    expect(findCategories).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { products: { some: { status: "PUBLISHED" } } },
      }),
    );
  });

  it("still lists the static pages when there are no categories", async () => {
    findCategories.mockResolvedValue([]);

    const urls = (await sitemap()).map(({ url }) => url);

    expect(urls).toContain("http://localhost:3000/products");
    expect(urls).toContain("http://localhost:3000/custom-order");
    expect(urls.some((url) => url.includes("/categories/"))).toBe(false);
    // Private pages stay out, including the admin request list.
    expect(urls.some((url) => /\/admin|\/order\/|\/checkout/.test(url))).toBe(
      false,
    );
  });
});
