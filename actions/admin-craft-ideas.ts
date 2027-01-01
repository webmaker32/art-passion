"use server";

import { revalidatePath } from "next/cache";
import { assertAdmin } from "@/lib/admin-auth";
import { invalidateCraftIdeasCache } from "@/lib/catalog-cache";
import { ideaAltSchema, ideaFormSchema, ideaIdSchema } from "@/lib/craft-idea-schema";
import {
  deleteIdea,
  deleteIdeaCover,
  publishIdea,
  saveIdea,
  unpublishIdea,
  updateIdeaCoverAlt,
  type IdeaMutationResult,
} from "@/lib/craft-ideas";

export type AdminIdeaActionResult =
  | { success: true; message: string; ideaId: string }
  | { success: false; message: string; fieldErrors?: Record<string, string> };

const unauthorizedResult: AdminIdeaActionResult = {
  success: false,
  message: "Your session expired. Please sign in again.",
};
const unknownIdea: AdminIdeaActionResult = { success: false, message: "Unknown idea." };
const checkFields = "Check the highlighted fields and try again.";

function toActionResult(result: IdeaMutationResult): AdminIdeaActionResult {
  switch (result.status) {
    case "ok":
      revalidatePath("/admin/craft-ideas", "layout");
      invalidateCraftIdeasCache();
      return { success: true, message: result.message, ideaId: result.ideaId };
    case "not_found":
      return { success: false, message: "That idea could not be found." };
    case "slug_taken":
      return {
        success: false,
        message: checkFields,
        fieldErrors: { slug: "This web address is already used by another idea." },
      };
    case "slug_locked":
      return {
        success: false,
        message: checkFields,
        fieldErrors: {
          slug: "This idea has been published, so its web address cannot change.",
        },
      };
    case "product_missing":
      return {
        success: false,
        message: "A linked product no longer exists. Reload the page and choose again.",
      };
    case "blocked":
      return { success: false, message: result.message };
  }
}

export async function saveAdminIdea(
  input: unknown,
  ideaId?: string,
): Promise<AdminIdeaActionResult> {
  const auth = await assertAdmin();
  if (!auth.authorized) return unauthorizedResult;

  const parsed = ideaFormSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = String(issue.path[0] ?? "");
      if (field && !fieldErrors[field]) fieldErrors[field] = issue.message;
    }
    return { success: false, message: checkFields, fieldErrors };
  }
  const parsedId = ideaIdSchema.shape.ideaId.optional().safeParse(ideaId);
  if (!parsedId.success) return unknownIdea;

  return toActionResult(await saveIdea(parsed.data, parsedId.data));
}

export async function publishAdminIdea(input: unknown): Promise<AdminIdeaActionResult> {
  const auth = await assertAdmin();
  if (!auth.authorized) return unauthorizedResult;

  const parsed = ideaIdSchema.safeParse(input);
  if (!parsed.success) return unknownIdea;
  return toActionResult(await publishIdea(parsed.data.ideaId));
}

export async function unpublishAdminIdea(input: unknown): Promise<AdminIdeaActionResult> {
  const auth = await assertAdmin();
  if (!auth.authorized) return unauthorizedResult;

  const parsed = ideaIdSchema.safeParse(input);
  if (!parsed.success) return unknownIdea;
  return toActionResult(await unpublishIdea(parsed.data.ideaId));
}

export async function deleteAdminIdea(input: unknown): Promise<AdminIdeaActionResult> {
  const auth = await assertAdmin();
  if (!auth.authorized) return unauthorizedResult;

  const parsed = ideaIdSchema.safeParse(input);
  if (!parsed.success) return unknownIdea;
  return toActionResult(await deleteIdea(parsed.data.ideaId));
}

export async function updateAdminIdeaCoverAlt(input: unknown): Promise<AdminIdeaActionResult> {
  const auth = await assertAdmin();
  if (!auth.authorized) return unauthorizedResult;

  const parsed = ideaAltSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, message: parsed.error.issues[0]?.message ?? "Invalid request." };
  }
  return toActionResult(await updateIdeaCoverAlt(parsed.data.ideaId, parsed.data.alt));
}

export async function deleteAdminIdeaCover(input: unknown): Promise<AdminIdeaActionResult> {
  const auth = await assertAdmin();
  if (!auth.authorized) return unauthorizedResult;

  const parsed = ideaIdSchema.safeParse(input);
  if (!parsed.success) return unknownIdea;
  return toActionResult(await deleteIdeaCover(parsed.data.ideaId));
}
