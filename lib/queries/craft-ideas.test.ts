import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { cacheTag, findFirst, findMany } = vi.hoisted(() => ({
  cacheTag: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(),
}));
vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag }));
vi.mock("@/lib/db", () => ({ prisma: { craftIdea: { findFirst, findMany } } }));

import { CATALOG_CACHE_TAG, CRAFT_IDEAS_CACHE_TAG } from "@/lib/catalog-cache";
import * as queries from "@/lib/queries/craft-ideas";

beforeEach(() => {
  vi.resetAllMocks();
  findFirst.mockResolvedValue(null);
  findMany.mockResolvedValue([]);
});

describe("drafts are never public", () => {
  const reads: Record<string, [() => Promise<unknown>, object]> = {
    getPublishedIdeas: [() => queries.getPublishedIdeas(3), {}],
    hasPublishedIdeas: [() => queries.hasPublishedIdeas(), {}],
    showIdeaLinks: [() => queries.showIdeaLinks(), {}],
    getIdeaBySlug: [() => queries.getIdeaBySlug("felt-play"), { slug: "felt-play" }],
    getIdeasForProduct: [
      () => queries.getIdeasForProduct("p1"),
      { products: { some: { productId: "p1" } } },
    ],
    getPublishedIdeaSlugs: [() => queries.getPublishedIdeaSlugs(), {}],
  };

  it.each(Object.entries(reads))("%s asks for published ideas only", async (_name, [read, where]) => {
    await read();
    const calls = [...findFirst.mock.calls, ...findMany.mock.calls];
    expect(calls).toHaveLength(1);
    expect(calls[0][0].where).toEqual({ ...where, status: "PUBLISHED" });
  });

  it("covers every shop read", () => {
    // ideasOrNone reads nothing itself.
    expect(Object.keys(queries).sort()).toEqual([...Object.keys(reads), "ideasOrNone"].sort());
  });

  it("is not bypassed by a shop file that reads the admin queries", () => {
    const files = ["app/(shop)", "components/storefront"].flatMap((dir) =>
      readdirSync(path.join(process.cwd(), dir), { recursive: true, encoding: "utf8" })
        .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
        .map((name) => path.join(process.cwd(), dir, name)),
    );
    expect(files.length).toBeGreaterThan(50);
    expect(
      files.filter((file) => /admin-craft-ideas|lib\/craft-ideas["']/.test(readFileSync(file, "utf8"))),
    ).toEqual([]);
  });
});

describe("getIdeaBySlug", () => {
  it.each(["Felt Play", "a/b", "\u0000", ""])("finds nothing for %j without a query", async (slug) => {
    expect(await queries.getIdeaBySlug(slug)).toBeNull();
    expect(findFirst).not.toHaveBeenCalled();
  });

  it("shows only published products, in the chosen order, and skips broken sections", async () => {
    findFirst.mockResolvedValue({
      slug: "felt-play",
      sections: [{ heading: "", text: "Play." }, { text: 5 }],
      products: [{ product: { id: "p2" } }, { product: { id: "p1" } }],
    });

    expect(await queries.getIdeaBySlug("felt-play")).toEqual({
      slug: "felt-play",
      sections: [{ heading: "", text: "Play." }],
      products: [{ id: "p2" }, { id: "p1" }],
    });
    expect(findFirst.mock.calls[0][0].select.products).toMatchObject({
      where: { product: { status: "PUBLISHED" } },
      orderBy: { position: "asc" },
    });
    // Product cards on the page follow catalogue changes too.
    expect(cacheTag).toHaveBeenCalledWith(CRAFT_IDEAS_CACHE_TAG, CATALOG_CACHE_TAG);
  });
});

describe("when the lookup fails", () => {
  it("hides the links and sections instead of throwing", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    findFirst.mockRejectedValue(new Error("database down"));
    findMany.mockRejectedValue(new Error("database down"));

    expect(await queries.showIdeaLinks()).toBe(false);
    expect(await queries.ideasOrNone(queries.getPublishedIdeas(3))).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it("shows the links once an idea is published", async () => {
    findFirst.mockResolvedValue({ id: "idea-1" });
    expect(await queries.showIdeaLinks()).toBe(true);
  });
});
