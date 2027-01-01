import { readFileSync } from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getIdeaBySlug, getPublishedIdeas } = vi.hoisted(() => ({
  getIdeaBySlug: vi.fn(),
  getPublishedIdeas: vi.fn(),
}));
vi.mock("@/lib/queries/craft-ideas", () => ({
  getIdeaBySlug,
  getPublishedIdeas,
  getPublishedIdeaSlugs: vi.fn(async () => []),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

// jsdom has no matchMedia, which the scroll effect needs.
vi.mock("@/components/storefront/scroll-reveal", () => ({
  ScrollReveal: ({ children }: { children: ReactNode }) => children,
}));

import CraftIdeaPage, {
  generateMetadata,
  generateStaticParams,
} from "@/app/(shop)/craft-ideas/[slug]/page";
import CraftIdeasPage, {
  generateMetadata as generateListMetadata,
} from "@/app/(shop)/craft-ideas/page";

const html = '<img src="x" onerror="alert(1)"><b>Bold</b>';
const idea = {
  id: "idea-1",
  title: "Felt play ideas",
  slug: "felt-play-ideas",
  summary: "Three quiet games.",
  coverUrl: "https://example.test/cover.jpg",
  coverAlt: "Felt animals on a table",
  ageRange: null,
  timeNeeded: null,
  materials: [],
  sections: [{ heading: "<i>Start</i>", text: html }],
  publishedAt: new Date("2026-12-20T05:00:00Z"),
  updatedAt: new Date("2026-12-21T05:00:00Z"),
  products: [],
};
const props = (slug = idea.slug) => ({ params: Promise.resolve({ slug }) });

beforeEach(() => {
  getIdeaBySlug.mockResolvedValue(idea);
  getPublishedIdeas.mockResolvedValue([idea]);
});
afterEach(cleanup);

describe("one craft idea", () => {
  it("is not found, in the metadata and the page, for a draft or unknown address", async () => {
    getIdeaBySlug.mockResolvedValue(null);
    await expect(generateMetadata(props("draft"))).rejects.toThrow("NOT_FOUND");
    await expect(CraftIdeaPage(props("draft"))).rejects.toThrow("NOT_FOUND");
  });

  it("shows HTML typed in a section as plain text", async () => {
    render(await CraftIdeaPage(props()));
    const article = screen.getByRole("article");

    expect(screen.getByText(html)).toBeVisible();
    expect(screen.getByRole("heading", { name: "<i>Start</i>" })).toBeVisible();
    expect(article.querySelector("b, i, [onerror]")).toBeNull();
    expect(article.querySelectorAll("img")).toHaveLength(1);
    expect(screen.getByAltText(idea.coverAlt)).toBeInTheDocument();
    expect(
      readFileSync(path.join(process.cwd(), "components/storefront/craft-idea-article.tsx"), "utf8"),
    ).not.toContain("dangerouslySetInnerHTML");
  });

  it("describes the idea for Google and shared links", async () => {
    expect(await generateMetadata(props())).toMatchObject({
      title: idea.title,
      description: idea.summary,
      alternates: { canonical: "/craft-ideas/felt-play-ideas" },
      openGraph: {
        type: "article",
        publishedTime: "2026-12-20T05:00:00.000Z",
        modifiedTime: "2026-12-21T05:00:00.000Z",
        images: [{ url: idea.coverUrl, alt: idea.coverAlt }],
      },
    });
  });

  it("prerenders a placeholder when nothing is published", async () => {
    expect(await generateStaticParams()).toEqual([{ slug: "__placeholder__" }]);
  });
});

describe("the craft ideas list", () => {
  it("links to each published idea", async () => {
    render(await CraftIdeasPage());
    expect(screen.getByRole("link", { name: /Felt play ideas/ })).toHaveAttribute(
      "href",
      "/craft-ideas/felt-play-ideas",
    );
    expect((await generateListMetadata()).robots).toBeUndefined();
  });

  it("is friendly, and hidden from Google, while it is empty", async () => {
    getPublishedIdeas.mockResolvedValue([]);
    render(await CraftIdeasPage());
    expect(screen.getByText("Our first ideas are on the way")).toBeVisible();
    expect(await generateListMetadata()).toMatchObject({ robots: { index: false } });
  });
});
