// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// Only the two craft idea models exist here, so a write to any other table
// (products, for example) fails the test.
const { db, state, destroyImage, warn } = vi.hoisted(() => ({
  db: {
    craftIdea: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
    },
    craftIdeaProduct: { deleteMany: vi.fn(), createMany: vi.fn() },
    $queryRaw: vi.fn(),
  },
  state: { rolledBack: false },
  destroyImage: vi.fn(),
  warn: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    ...db,
    $transaction: async (run: (tx: typeof db) => Promise<unknown>) => {
      try {
        return await run(db);
      } catch (error) {
        state.rolledBack = true;
        throw error;
      }
    },
  },
}));
vi.mock("@/lib/storage", () => ({ storage: { destroyImage } }));
vi.mock("@/lib/logger", () => ({ logger: { warn } }));

import { Prisma } from "@/generated/prisma/client";
import { CRAFT_IDEA_IMAGE_FOLDER, ideaFormSchema, readIdeaSections } from "@/lib/craft-idea-schema";
import {
  commitIdeaCover,
  deleteIdea,
  deleteIdeaCover,
  publishIdea,
  saveIdea,
  unpublishIdea,
} from "@/lib/craft-ideas";
import { CUSTOM_REQUEST_IMAGE_FOLDER } from "@/lib/custom-request-images";
import type { VerifiedImageAsset } from "@/lib/storage";
import { planUploadReconcile } from "@/lib/upload-reconcile";

const form = {
  title: "Felt play ideas",
  slug: "felt-play-ideas",
  summary: "Three quiet games.",
  sections: [{ heading: "Start", text: "Lay out the pieces." }],
  coverAlt: "Felt animals on a table",
  ageRange: "",
  timeNeeded: "",
  materials: [],
  productIds: ["p2", "p1"],
};
const complete = {
  status: "PUBLISHED",
  publishedAt: null as Date | null,
  summary: form.summary,
  sections: form.sections as unknown,
  coverUrl: "https://res.cloudinary.com/test-cloud/cover.jpg" as string | null,
  coverAlt: "Felt animals on a table",
};
const oldPhoto = `${CRAFT_IDEA_IMAGE_FOLDER}/old`;
const asset = {
  publicId: `${CRAFT_IDEA_IMAGE_FOLDER}/new`,
  url: "https://res.cloudinary.com/test-cloud/new.jpg",
} as VerifiedImageAsset;

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError("test", { code, clientVersion: "test" });

/** The locked row of the idea being edited. */
function existingIdea(
  idea: { slug: string; publishedAt: Date | null; coverUrl?: string | null } | null,
) {
  db.$queryRaw.mockResolvedValue(idea ? [{ coverUrl: complete.coverUrl, ...idea }] : []);
}

beforeEach(() => {
  vi.resetAllMocks();
  state.rolledBack = false;
  destroyImage.mockResolvedValue({ ok: true });
  db.craftIdea.findUnique.mockResolvedValue(null);
  db.craftIdea.create.mockResolvedValue({ id: "idea-1" });
  db.craftIdea.update.mockResolvedValue(complete);
});

describe("idea form rules", () => {
  const problems = (productIds: string[]) =>
    ideaFormSchema.safeParse({ ...form, productIds }).error?.issues.map(({ message }) => message);

  it("links at most 4 products, and none of them twice", () => {
    expect(problems(["a", "b", "c", "d"])).toBeUndefined();
    expect(problems(["a", "b", "c", "d", "e"])).toEqual(["Link at most 4 products."]);
    expect(problems(["a", "a"])).toEqual(["The same product is linked twice."]);
  });

  it("drops a blank section, but not a heading without text", () => {
    const blank = { heading: " ", text: "" };
    const saved = ideaFormSchema.parse({ ...form, sections: [blank, form.sections[0]] });
    expect(saved.sections).toEqual(form.sections);

    const heading = { heading: "Start", text: " " };
    const refused = ideaFormSchema.safeParse({ ...form, sections: [heading] });
    expect(refused.error?.issues.map(({ message }) => message)).toEqual([
      "Write some text, or remove this section.",
    ]);
  });

  it("leaves out saved sections it cannot read", () => {
    expect(readIdeaSections([form.sections[0], { heading: "No text" }, null])).toEqual(form.sections);
    expect(readIdeaSections("broken")).toEqual([]);
  });
});

describe("saveIdea", () => {
  it("creates a draft with the products in the chosen order", async () => {
    expect(await saveIdea(form)).toMatchObject({ status: "ok", ideaId: "idea-1" });

    const { data } = db.craftIdea.create.mock.calls[0][0];
    expect(data.products).toEqual({
      create: [
        { productId: "p2", position: 0 },
        { productId: "p1", position: 1 },
      ],
    });
    // The database default (DRAFT) applies: saving never publishes.
    expect(data).not.toHaveProperty("status");
    expect(data).not.toHaveProperty("publishedAt");
  });

  it("replaces the links of an existing idea, in the new order", async () => {
    existingIdea({ slug: form.slug, publishedAt: null });
    expect(await saveIdea(form, "idea-1")).toMatchObject({ status: "ok" });
    expect(db.craftIdea.update.mock.calls[0][0].data).toMatchObject({ coverAlt: form.coverAlt });

    expect(db.craftIdeaProduct.deleteMany).toHaveBeenCalledWith({ where: { ideaId: "idea-1" } });
    expect(db.craftIdeaProduct.createMany).toHaveBeenCalledWith({
      data: [
        { ideaId: "idea-1", productId: "p2", position: 0 },
        { ideaId: "idea-1", productId: "p1", position: 1 },
      ],
    });
  });

  it("does not bring back the description of a photo deleted in another tab", async () => {
    existingIdea({ slug: form.slug, publishedAt: null, coverUrl: null });
    await saveIdea(form, "idea-1");
    expect(db.craftIdea.update.mock.calls[0][0].data).toMatchObject({ coverAlt: "" });
  });

  it("refuses a slug another idea uses, also when two saves race", async () => {
    db.craftIdea.findUnique.mockResolvedValue({ id: "other" });
    expect(await saveIdea(form)).toEqual({ status: "slug_taken" });
    expect(db.craftIdea.create).not.toHaveBeenCalled();

    db.craftIdea.findUnique.mockResolvedValue(null);
    db.craftIdea.create.mockRejectedValue(prismaError("P2002"));
    expect(await saveIdea(form)).toEqual({ status: "slug_taken" });
  });

  it("locks the row before checking the slug, so a publish cannot slip in between", async () => {
    existingIdea({ slug: form.slug, publishedAt: null });
    await saveIdea(form, "idea-1");
    expect(db.$queryRaw.mock.calls[0][0].join("?")).toMatch(/WHERE "id" = \? FOR UPDATE/);
    expect(db.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      db.craftIdea.update.mock.invocationCallOrder[0],
    );
  });

  it("locks the slug after the first publish, even while unpublished", async () => {
    existingIdea({ slug: "first-address", publishedAt: new Date() });
    expect(await saveIdea(form, "idea-1")).toEqual({ status: "slug_locked" });
    expect(db.craftIdea.update).not.toHaveBeenCalled();

    existingIdea({ slug: "first-address", publishedAt: null });
    expect(await saveIdea(form, "idea-1")).toMatchObject({ status: "ok" });
  });

  it("rolls back when a linked product was deleted meanwhile", async () => {
    existingIdea({ slug: form.slug, publishedAt: null });
    db.craftIdeaProduct.createMany.mockRejectedValue(prismaError("P2003"));
    expect(await saveIdea(form, "idea-1")).toEqual({ status: "product_missing" });
    expect(state.rolledBack).toBe(true);
  });

  it("does not let a published idea lose what publishing needs", async () => {
    existingIdea({ slug: form.slug, publishedAt: new Date() });
    db.craftIdea.update.mockResolvedValue({ ...complete, sections: [] });
    expect(await saveIdea({ ...form, sections: [] }, "idea-1")).toEqual({
      status: "blocked",
      message: "A published idea needs at least one section.",
    });
    expect(state.rolledBack).toBe(true);

    db.craftIdea.update.mockResolvedValue({ ...complete, coverAlt: "" });
    expect(await saveIdea({ ...form, coverAlt: "" }, "idea-1")).toMatchObject({ status: "blocked" });

    // The same save is fine for a draft.
    db.craftIdea.update.mockResolvedValue({ ...complete, status: "DRAFT", sections: [] });
    expect(await saveIdea({ ...form, sections: [] }, "idea-1")).toMatchObject({ status: "ok" });
  });

  it("reports an idea that no longer exists", async () => {
    existingIdea(null);
    expect(await saveIdea(form, "gone")).toEqual({ status: "not_found" });
    expect(db.craftIdea.update).not.toHaveBeenCalled();
  });
});

describe("publishing", () => {
  it.each([
    ["a short summary", { summary: " " }],
    ["at least one section", { sections: [] }],
    ["a cover photo", { coverUrl: null }],
    ["a description of the cover photo", { coverAlt: "" }],
  ])("needs %s", async (missing, change) => {
    db.craftIdea.update.mockResolvedValue({ ...complete, ...change });
    expect(await publishIdea("idea-1")).toEqual({
      status: "blocked",
      message: `A published idea needs ${missing}.`,
    });
    expect(state.rolledBack).toBe(true);
  });

  it("sets the publish date once and keeps it on a second publish", async () => {
    expect(await publishIdea("idea-1")).toMatchObject({ status: "ok" });
    expect(db.craftIdea.update.mock.calls.map(([{ data }]) => data)).toEqual([
      { status: "PUBLISHED" },
      { publishedAt: expect.any(Date) },
    ]);

    db.craftIdea.update.mockClear();
    db.craftIdea.update.mockResolvedValue({ ...complete, publishedAt: new Date("2026-12-01") });
    expect(await publishIdea("idea-1")).toMatchObject({ status: "ok" });
    expect(db.craftIdea.update.mock.calls.map(([{ data }]) => data)).toEqual([
      { status: "PUBLISHED" },
    ]);
  });

  it("keeps the publish date when unpublishing", async () => {
    expect(await unpublishIdea("idea-1")).toMatchObject({ status: "ok" });
    expect(db.craftIdea.update.mock.calls[0][0].data).toEqual({ status: "DRAFT" });
  });
});

describe("deleteIdea", () => {
  beforeEach(() => {
    db.craftIdea.delete.mockResolvedValue({ coverPublicId: oldPhoto });
  });

  it("deletes only the idea and its own photo", async () => {
    expect(await deleteIdea("idea-1")).toMatchObject({ status: "ok" });
    expect(db.craftIdea.delete).toHaveBeenCalledExactlyOnceWith({
      where: { id: "idea-1" },
      select: { coverPublicId: true },
    });
    expect(destroyImage.mock.calls).toEqual([[oldPhoto]]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("tries a failed photo removal once more, logs it and still succeeds", async () => {
    destroyImage.mockResolvedValueOnce({ ok: false }).mockRejectedValueOnce(new Error("offline"));
    expect(await deleteIdea("idea-1")).toMatchObject({ status: "ok" });
    expect(destroyImage.mock.calls).toEqual([[oldPhoto], [oldPhoto]]);
    expect(warn).toHaveBeenCalledExactlyOnceWith("craft_idea_photo_cleanup_failed");
  });

  it("removes no photo when the idea is already gone", async () => {
    db.craftIdea.delete.mockRejectedValue(prismaError("P2025"));
    expect(await deleteIdea("idea-1")).toEqual({ status: "not_found" });
    expect(destroyImage).not.toHaveBeenCalled();
  });
});

describe("cover photo", () => {
  it("saves the new photo first, then removes the one it replaces", async () => {
    db.$queryRaw.mockResolvedValue([{ coverPublicId: oldPhoto }]);
    expect(await commitIdeaCover("idea-1", asset)).toEqual({ url: asset.url, alt: complete.coverAlt });

    expect(db.craftIdea.update.mock.calls[0][0].data).toEqual({
      coverPublicId: asset.publicId,
      coverUrl: asset.url,
    });
    expect(destroyImage.mock.calls).toEqual([[oldPhoto]]);
    expect(db.craftIdea.update.mock.invocationCallOrder[0]).toBeLessThan(
      destroyImage.mock.invocationCallOrder[0],
    );
  });

  it("keeps the old photo when the save fails, and reports a missing idea", async () => {
    db.$queryRaw.mockResolvedValue([{ coverPublicId: oldPhoto }]);
    db.craftIdea.update.mockRejectedValue(new Error("database down"));
    await expect(commitIdeaCover("idea-1", asset)).rejects.toThrow();

    db.$queryRaw.mockResolvedValue([]);
    expect(await commitIdeaCover("gone", asset)).toBeNull();
    expect(destroyImage).not.toHaveBeenCalled();
  });

  it("does not let a published idea lose its photo", async () => {
    db.craftIdea.findUnique.mockResolvedValue({ coverPublicId: oldPhoto, status: "PUBLISHED" });
    db.craftIdea.updateMany.mockResolvedValue({ count: 0 });
    expect(await deleteIdeaCover("idea-1")).toEqual({
      status: "blocked",
      message: expect.stringContaining("A published idea needs a cover photo."),
    });
    expect(db.craftIdea.updateMany.mock.calls[0][0].where).toMatchObject({ status: "DRAFT" });
    expect(destroyImage).not.toHaveBeenCalled();
  });

  it("removes a draft's photo, unless it changed in another tab", async () => {
    db.craftIdea.findUnique.mockResolvedValue({ coverPublicId: oldPhoto, status: "DRAFT" });
    db.craftIdea.updateMany.mockResolvedValue({ count: 0 });
    expect(await deleteIdeaCover("idea-1")).toEqual({
      status: "blocked",
      message: "This idea changed in another tab. Reload the page and try again.",
    });
    expect(destroyImage).not.toHaveBeenCalled();

    db.craftIdea.updateMany.mockResolvedValue({ count: 1 });
    expect(await deleteIdeaCover("idea-1")).toMatchObject({ status: "ok" });
    expect(destroyImage.mock.calls).toEqual([[oldPhoto]]);
  });

  it("is never a candidate for the custom request photo clean-up", () => {
    const plan = planUploadReconcile({
      assets: [{ publicId: asset.publicId, createdAt: new Date(0) }],
      knownPublicIds: new Set(),
      folder: CUSTOM_REQUEST_IMAGE_FOLDER,
      now: new Date(),
    });
    expect(plan.orphans).toEqual([]);

    const script = readFileSync(path.join(process.cwd(), "scripts/reconcile-uploads.ts"), "utf8");
    expect(script.match(/prefix: .*/g)).toEqual(["prefix: `${CUSTOM_REQUEST_IMAGE_FOLDER}/`,"]);
    expect(script.match(/folder: .*/g)).toEqual(["folder: CUSTOM_REQUEST_IMAGE_FOLDER,"]);
  });
});

describe("the craft ideas migration", () => {
  const statements = readFileSync(
    path.join(process.cwd(), "prisma/migrations/20270101090000_add_craft_ideas/migration.sql"),
    "utf8",
  )
    .replace(/^--.*$/gm, "")
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);

  it("only adds new things and changes no existing table", () => {
    expect(statements.length).toBeGreaterThan(0);
    const other = statements.filter(
      (statement) =>
        !/^CREATE (TYPE "CraftIdeaStatus"|TABLE "CraftIdea(Product)?" )/.test(statement) &&
        !/^CREATE (UNIQUE )?INDEX "\w+" ON "CraftIdea(Product)?"/.test(statement) &&
        !/^ALTER TABLE "CraftIdeaProduct" ADD CONSTRAINT /.test(statement),
    );
    expect(other).toEqual([]);
  });

  it("cascades only onto the link table", () => {
    const cascades = statements.filter((statement) => /ON DELETE/.test(statement));
    expect(cascades).toHaveLength(2);
    for (const statement of cascades) {
      expect(statement).toMatch(/^ALTER TABLE "CraftIdeaProduct" .* ON DELETE CASCADE /);
    }
  });
});
