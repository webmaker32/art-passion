import { z } from "zod";
import { slugSchema } from "@/lib/admin-product-schema";
import {
  cleanLine,
  cleanParagraphs,
  isPlainLine,
  isPlainText,
} from "@/lib/plain-text";

/**
 * Shared by the admin form and the server. No "server-only" guard and no
 * Prisma import, so the browser checks the same rules the server does.
 */

export const CRAFT_IDEA_IMAGE_FOLDER = "art-passion/craft-ideas";
export const MAX_IDEA_PRODUCTS = 4;
export const MAX_IDEA_SECTIONS = 20;
export const MAX_IDEA_MATERIALS = 30;
export const IDEA_ALT_MAX = 300;

const line = (max: number, tooLong: string) =>
  z
    .string()
    .transform(cleanLine)
    .pipe(
      z
        .string()
        .max(max, tooLong)
        .refine(isPlainLine, "Use plain text on one line only."),
    );

const paragraphs = (max: number, tooLong: string) =>
  z
    .string()
    .transform(cleanParagraphs)
    .pipe(
      z.string().max(max, tooLong).refine(isPlainText, "Use plain text only."),
    );

export const ideaSectionSchema = z.object({
  heading: line(120, "A heading can be at most 120 characters."),
  text: paragraphs(3000, "A section can be at most 3,000 characters.").pipe(
    z.string().min(1, "Write some text, or remove this section."),
  ),
});
export type IdeaSection = z.output<typeof ideaSectionSchema>;

/** In the form a section may be left empty: it is dropped when saving. */
const formSectionSchema = z
  .object({
    heading: ideaSectionSchema.shape.heading,
    text: paragraphs(3000, "A section can be at most 3,000 characters."),
  })
  .refine((section) => section.text !== "" || section.heading === "", {
    path: ["text"],
    message: "Write some text, or remove this section.",
  });

/** A draft needs only a title and a slug. Publishing needs more: see ideaPublishProblem. */
export const ideaFormSchema = z.object({
  title: line(120, "Title must be at most 120 characters.").pipe(
    z.string().min(2, "Title is required."),
  ),
  slug: slugSchema,
  summary: line(240, "Summary must be at most 240 characters."),
  sections: z
    .array(formSectionSchema)
    .max(MAX_IDEA_SECTIONS, `Add at most ${MAX_IDEA_SECTIONS} sections.`)
    .transform((sections) => sections.filter((section) => section.text !== "")),
  ageRange: line(80, "Age range must be at most 80 characters."),
  timeNeeded: line(80, "Time needed must be at most 80 characters."),
  materials: z
    .array(
      line(80, "Each material must be at most 80 characters.").pipe(
        z.string().min(1),
      ),
    )
    .max(MAX_IDEA_MATERIALS, `Add at most ${MAX_IDEA_MATERIALS} materials.`),
  productIds: z
    .array(z.string().min(1).max(128))
    .max(MAX_IDEA_PRODUCTS, `Link at most ${MAX_IDEA_PRODUCTS} products.`)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: "The same product is linked twice.",
    }),
});
export type IdeaFormInput = z.input<typeof ideaFormSchema>;
export type IdeaFormData = z.output<typeof ideaFormSchema>;

export const ideaIdSchema = z.object({
  ideaId: z.string().min(1, "Unknown idea.").max(128),
});

export const ideaAltSchema = ideaIdSchema.extend({
  alt: line(IDEA_ALT_MAX, "Photo description is too long."),
});

/** The sections saved in the database. Anything unreadable is left out. */
export function readIdeaSections(value: unknown): IdeaSection[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = ideaSectionSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

/** Why an idea cannot be published yet, in the owner's words, or null. */
export function ideaPublishProblem(idea: {
  summary: string;
  sections: unknown;
  coverUrl: string | null;
  coverAlt: string;
}): string | null {
  const missing: string[] = [];
  if (!idea.summary.trim()) missing.push("a short summary");
  if (readIdeaSections(idea.sections).length === 0) missing.push("at least one section");
  if (!idea.coverUrl) missing.push("a cover photo");
  else if (!idea.coverAlt.trim()) missing.push("a description of the cover photo");
  if (missing.length === 0) return null;
  const last = missing.pop();
  return `A published idea needs ${missing.length > 0 ? `${missing.join(", ")} and ` : ""}${last}.`;
}

export type IdeaCover = { url: string; alt: string };

export type IdeaCoverUploadResult =
  | { success: true; message: string; cover: IdeaCover }
  | { success: false; code: string; message: string };
