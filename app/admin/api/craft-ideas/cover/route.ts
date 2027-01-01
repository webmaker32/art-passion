import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/admin-auth";
import { revalidateCraftIdeasCache } from "@/lib/catalog-cache";
import {
  CRAFT_IDEA_IMAGE_FOLDER,
  ideaIdSchema,
  type IdeaCover,
  type IdeaCoverUploadResult,
} from "@/lib/craft-idea-schema";
import { commitIdeaCover } from "@/lib/craft-ideas";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { storage, type VerifiedImageAsset } from "@/lib/storage";
import { checkUploadOrigin, readImageForm, UploadRequestError } from "@/lib/upload-request";

function respond(body: IdeaCoverUploadResult, status: number) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
function failure(status: number, code: string, message: string) {
  return respond({ success: false, code, message }, status);
}
async function cleanup(asset: VerifiedImageAsset) {
  try {
    if (!(await storage.destroyImage(asset.publicId)).ok) logger.warn("upload_cleanup_failed");
  } catch {
    logger.warn("upload_cleanup_failed");
  }
}

/** Adds or replaces one idea's cover photo. Same steps as the product upload route. */
export async function POST(request: Request) {
  try {
    const auth = await assertAdmin();
    if (!auth.authorized) {
      return failure(401, "unauthenticated", "Your session expired. Please sign in again.");
    }
    checkUploadOrigin(request);
    const { fields, bytes, mimeType } = await readImageForm(
      request,
      ["ideaId"],
      "Send exactly one idea and one image.",
    );
    const parsed = ideaIdSchema.safeParse(fields);
    if (!parsed.success) return failure(400, "invalid_request", "Choose a valid idea and image.");
    const { ideaId } = parsed.data;
    const idea = await prisma.craftIdea.findUnique({ where: { id: ideaId }, select: { id: true } });
    if (!idea) return failure(404, "not_found", "That idea could not be found.");

    let asset: VerifiedImageAsset;
    try {
      // Phone photos can carry the place they were taken, so that is removed.
      asset = await storage.uploadImage(bytes, mimeType, {
        folder: CRAFT_IDEA_IMAGE_FOLDER,
        stripMetadata: true,
      });
    } catch {
      logger.warn("upload_failed");
      return failure(502, "upload_failed", "Image upload failed. Please try again.");
    }

    let cover: IdeaCover | null;
    try {
      cover = await commitIdeaCover(ideaId, asset);
    } catch {
      // The save may still have gone through: look before deleting the photo.
      try {
        const committed = await prisma.craftIdea.findUnique({
          where: { coverPublicId: asset.publicId },
          select: { id: true },
        });
        if (!committed) await cleanup(asset);
      } catch {
        logger.warn("upload_cleanup_failed");
      }
      return failure(503, "save_failed", "The photo could not be confirmed saved. Reload the page before trying again.");
    }
    if (!cover) {
      await cleanup(asset);
      return failure(404, "not_found", "That idea could not be found.");
    }

    // A cache failure must never turn a saved photo into an error.
    try {
      revalidatePath("/admin/craft-ideas", "layout");
      revalidateCraftIdeasCache();
    } catch {
      logger.warn("revalidation_failed");
    }
    return respond({ success: true, message: "Photo saved.", cover }, 201);
  } catch (error) {
    if (error instanceof UploadRequestError) return failure(error.status, error.code, error.message);
    logger.warn("upload_failed");
    return failure(503, "unavailable", "Image uploads are temporarily unavailable. Please try again.");
  }
}
