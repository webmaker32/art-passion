import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { ideaPublishProblem, type IdeaCover, type IdeaFormData } from "@/lib/craft-idea-schema";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { storage, type VerifiedImageAsset } from "@/lib/storage";

/**
 * Writing side of Craft ideas, used by actions/admin-craft-ideas.ts and the
 * cover upload route. The callers check the admin login first.
 */

export type IdeaMutationResult =
  | { status: "ok"; ideaId: string; message: string }
  | { status: "not_found" }
  | { status: "slug_taken" }
  | { status: "slug_locked" }
  | { status: "product_missing" }
  | { status: "blocked"; message: string };

/** Rolls the transaction back and carries the reason out. */
class IdeaRuleError extends Error {
  constructor(readonly result: IdeaMutationResult) {
    super("Craft idea rule");
  }
}

const publishSelect = {
  status: true,
  publishedAt: true,
  summary: true,
  sections: true,
  coverUrl: true,
  coverAlt: true,
} satisfies Prisma.CraftIdeaSelect;

async function runIdeaWrite(
  write: () => Promise<IdeaMutationResult>,
): Promise<IdeaMutationResult> {
  try {
    return await write();
  } catch (error) {
    if (error instanceof IdeaRuleError) return error.result;
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") return { status: "slug_taken" };
      // A linked product was deleted while the form was open.
      if (error.code === "P2003") return { status: "product_missing" };
      if (error.code === "P2025") return { status: "not_found" };
    }
    throw error;
  }
}

export async function saveIdea(
  data: IdeaFormData,
  ideaId?: string,
): Promise<IdeaMutationResult> {
  const { productIds, ...fields } = data;
  const links = productIds.map((productId, position) => ({ productId, position }));

  return runIdeaWrite(async () => {
    const sameSlug = await prisma.craftIdea.findUnique({
      where: { slug: fields.slug },
      select: { id: true },
    });
    if (sameSlug && sameSlug.id !== ideaId) return { status: "slug_taken" };

    if (!ideaId) {
      const created = await prisma.craftIdea.create({
        data: { ...fields, products: { create: links } },
        select: { id: true },
      });
      return { status: "ok", ideaId: created.id, message: "Draft created." };
    }

    return prisma.$transaction(async (tx): Promise<IdeaMutationResult> => {
      // Locks the row, so publishing or another save at the same time waits.
      const rows = await tx.$queryRaw<Array<{ slug: string; publishedAt: Date | null }>>`
        SELECT "slug", "publishedAt" FROM "CraftIdea" WHERE "id" = ${ideaId} FOR UPDATE
      `;
      const existing = rows[0];
      if (!existing) return { status: "not_found" };
      // Google and shared links point at the address once it has been public.
      if (existing.publishedAt && existing.slug !== fields.slug) {
        return { status: "slug_locked" };
      }
      const saved = await tx.craftIdea.update({
        where: { id: ideaId },
        data: fields,
        select: publishSelect,
      });
      if (saved.status === "PUBLISHED") {
        const problem = ideaPublishProblem(saved);
        if (problem) throw new IdeaRuleError({ status: "blocked", message: problem });
      }
      await tx.craftIdeaProduct.deleteMany({ where: { ideaId } });
      if (links.length > 0) {
        await tx.craftIdeaProduct.createMany({
          data: links.map((link) => ({ ...link, ideaId })),
        });
      }
      return { status: "ok", ideaId, message: "Idea saved." };
    });
  });
}

export async function publishIdea(ideaId: string): Promise<IdeaMutationResult> {
  return runIdeaWrite(() =>
    prisma.$transaction(async (tx): Promise<IdeaMutationResult> => {
      const idea = await tx.craftIdea.update({
        where: { id: ideaId },
        data: { status: "PUBLISHED" },
        select: publishSelect,
      });
      const problem = ideaPublishProblem(idea);
      if (problem) throw new IdeaRuleError({ status: "blocked", message: problem });
      // Kept when an idea is unpublished and published again.
      if (!idea.publishedAt) {
        await tx.craftIdea.update({
          where: { id: ideaId },
          data: { publishedAt: new Date() },
          select: { id: true },
        });
      }
      return { status: "ok", ideaId, message: "Idea published. It is now in the shop." };
    }),
  );
}

export async function unpublishIdea(ideaId: string): Promise<IdeaMutationResult> {
  return runIdeaWrite(async () => {
    await prisma.craftIdea.update({
      where: { id: ideaId },
      data: { status: "DRAFT" },
      select: { id: true },
    });
    return { status: "ok", ideaId, message: "Idea unpublished. Visitors can no longer see it." };
  });
}

/** Deletes the idea and its links, then its photo. Products are not touched. */
export async function deleteIdea(ideaId: string): Promise<IdeaMutationResult> {
  return runIdeaWrite(async () => {
    const deleted = await prisma.craftIdea.delete({
      where: { id: ideaId },
      select: { coverPublicId: true },
    });
    await removeStoredPhoto(deleted.coverPublicId);
    return { status: "ok", ideaId, message: "Idea deleted." };
  });
}

/**
 * Removes a photo no idea uses any more. Tried twice, like deleted product
 * photos; a failure is logged and never undoes the saved change.
 */
async function removeStoredPhoto(publicId: string | null): Promise<void> {
  if (!publicId) return;
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await storage.destroyImage(publicId).catch(() => ({ ok: false as const }));
    if (result.ok) return;
  }
  logger.warn("craft_idea_photo_cleanup_failed");
}

/** Saves an uploaded cover, then removes the photo it replaces. */
export async function commitIdeaCover(
  ideaId: string,
  asset: VerifiedImageAsset,
): Promise<IdeaCover | null> {
  const saved = await prisma.$transaction(async (tx) => {
    // Locks the row, so two uploads at once cannot both replace the same photo
    // and leave one of them behind.
    const rows = await tx.$queryRaw<Array<{ coverPublicId: string | null }>>`
      SELECT "coverPublicId" FROM "CraftIdea" WHERE "id" = ${ideaId} FOR UPDATE
    `;
    const previous = rows[0];
    if (!previous) return null;
    const idea = await tx.craftIdea.update({
      where: { id: ideaId },
      data: { coverPublicId: asset.publicId, coverUrl: asset.url },
      select: { coverAlt: true },
    });
    return { alt: idea.coverAlt, previousPublicId: previous.coverPublicId };
  });
  if (!saved) return null;
  await removeStoredPhoto(saved.previousPublicId);
  return { url: asset.url, alt: saved.alt };
}

export async function updateIdeaCoverAlt(
  ideaId: string,
  alt: string,
): Promise<IdeaMutationResult> {
  return runIdeaWrite(() =>
    prisma.$transaction(async (tx): Promise<IdeaMutationResult> => {
      const idea = await tx.craftIdea.update({
        where: { id: ideaId },
        data: { coverAlt: alt },
        select: publishSelect,
      });
      if (idea.status === "PUBLISHED") {
        const problem = ideaPublishProblem(idea);
        if (problem) throw new IdeaRuleError({ status: "blocked", message: problem });
      }
      return { status: "ok", ideaId, message: "Photo description saved." };
    }),
  );
}

/** Removes a draft's cover. A published idea must keep one, so replace it instead. */
export async function deleteIdeaCover(ideaId: string): Promise<IdeaMutationResult> {
  return runIdeaWrite(async () => {
    const idea = await prisma.craftIdea.findUnique({
      where: { id: ideaId },
      select: { coverPublicId: true, status: true },
    });
    if (!idea) return { status: "not_found" };
    // Only while it is still a draft with this same photo.
    const cleared = await prisma.craftIdea.updateMany({
      where: { id: ideaId, status: "DRAFT", coverPublicId: idea.coverPublicId },
      data: { coverPublicId: null, coverUrl: null, coverAlt: "" },
    });
    if (cleared.count !== 1) {
      return {
        status: "blocked",
        message:
          idea.status === "PUBLISHED"
            ? "A published idea needs a cover photo. Replace the photo, or unpublish the idea first."
            : "This idea changed in another tab. Reload the page and try again.",
      };
    }
    await removeStoredPhoto(idea.coverPublicId);
    return { status: "ok", ideaId, message: "Photo deleted." };
  });
}
