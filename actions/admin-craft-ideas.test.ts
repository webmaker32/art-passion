import { beforeEach, describe, expect, it, vi } from "vitest";

const { saveIdea, publishIdea, invalidateCraftIdeasCache } = vi.hoisted(() => ({
  saveIdea: vi.fn(),
  publishIdea: vi.fn(),
  invalidateCraftIdeasCache: vi.fn(),
}));
// Signed-out calls are covered by lib/admin-access-audit.test.ts.
vi.mock("@/lib/admin-auth", () => ({ assertAdmin: async () => ({ authorized: true }) }));
vi.mock("@/lib/craft-ideas", () => ({ saveIdea, publishIdea }));
vi.mock("@/lib/catalog-cache", () => ({ invalidateCraftIdeasCache }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { publishAdminIdea, saveAdminIdea } from "@/actions/admin-craft-ideas";

const input = {
  title: " Felt play ",
  slug: "felt-play",
  summary: "",
  sections: [],
  coverAlt: "",
  ageRange: "",
  timeNeeded: "",
  materials: [],
  productIds: [],
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("saveAdminIdea", () => {
  it("saves cleaned fields, drops unknown ones and refreshes the shop", async () => {
    saveIdea.mockResolvedValue({ status: "ok", ideaId: "idea-1", message: "Draft created." });
    const result = await saveAdminIdea({ ...input, status: "PUBLISHED", publishedAt: new Date() });

    expect(result).toEqual({ success: true, ideaId: "idea-1", message: "Draft created." });
    expect(saveIdea).toHaveBeenCalledWith({ ...input, title: "Felt play" }, undefined);
    expect(invalidateCraftIdeasCache).toHaveBeenCalledTimes(1);
  });

  it("refuses too many or repeated products without saving", async () => {
    for (const productIds of [["a", "b", "c", "d", "e"], ["a", "a"]]) {
      expect(await saveAdminIdea({ ...input, productIds })).toMatchObject({
        success: false,
        fieldErrors: { productIds: expect.any(String) },
      });
    }
    expect(saveIdea).not.toHaveBeenCalled();
  });

  it.each(["slug_taken", "slug_locked"])("shows %s next to the web address", async (status) => {
    saveIdea.mockResolvedValue({ status });
    expect(await saveAdminIdea(input, "idea-1")).toMatchObject({
      success: false,
      fieldErrors: { slug: expect.any(String) },
    });
    expect(invalidateCraftIdeasCache).not.toHaveBeenCalled();
  });
});

describe("publishAdminIdea", () => {
  it("passes on why an idea cannot be published", async () => {
    publishIdea.mockResolvedValue({ status: "blocked", message: "A published idea needs a cover photo." });
    expect(await publishAdminIdea({ ideaId: "idea-1" })).toEqual({
      success: false,
      message: "A published idea needs a cover photo.",
    });
    expect(invalidateCraftIdeasCache).not.toHaveBeenCalled();
  });
});
