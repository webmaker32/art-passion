"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { toast } from "sonner";
import {
  deleteAdminIdea,
  publishAdminIdea,
  saveAdminIdea,
  unpublishAdminIdea,
} from "@/actions/admin-craft-ideas";
import { SectionCard } from "@/components/admin/admin-cards";
import {
  AdminInput,
  AdminSelect,
  AdminTextarea,
} from "@/components/admin/admin-controls";
import { CraftIdeaCover } from "@/components/admin/craft-idea-cover";
import { CraftIdeaStatusBadge } from "@/components/admin/craft-idea-status-badge";
import { useUnsavedChangesWarning } from "@/components/admin/use-unsaved-changes";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { slugifyTitle } from "@/lib/admin-product-schema";
import {
  ideaFormSchema,
  MAX_IDEA_PRODUCTS,
  MAX_IDEA_SECTIONS,
  type IdeaFormData,
  type IdeaFormInput,
} from "@/lib/craft-idea-schema";
import type {
  AdminIdeaEdit,
  IdeaProductChoice,
} from "@/lib/queries/admin-craft-ideas";

const emptySection = { heading: "", text: "" };

function formDefaults(idea: AdminIdeaEdit | null): IdeaFormInput {
  return {
    title: idea?.title ?? "",
    slug: idea?.slug ?? "",
    summary: idea?.summary ?? "",
    sections: idea?.sections ?? [emptySection],
    coverAlt: idea?.cover?.alt ?? "",
    ageRange: idea?.ageRange ?? "",
    timeNeeded: idea?.timeNeeded ?? "",
    materials: idea?.materials ?? [],
    productIds: idea?.productIds ?? [],
  };
}

const toLines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p className="text-destructive text-xs" id={id}>
      {message}
    </p>
  );
}

/** Moves the keyboard focus once the list has been redrawn. */
function focusSoon(...ids: string[]) {
  requestAnimationFrame(() => {
    for (const id of ids) {
      const element = document.getElementById(id);
      if (element && !element.matches(":disabled")) return element.focus();
    }
  });
}

/** The message of a list field: its own, or the first one among its entries. */
function listMessage(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  if ("message" in error && typeof error.message === "string")
    return error.message;
  if ("root" in error) return listMessage(error.root);
  return Array.isArray(error)
    ? error.map(listMessage).find(Boolean)
    : undefined;
}

type CraftIdeaFormProps = {
  idea: AdminIdeaEdit | null;
  products: IdeaProductChoice[];
};

/**
 * Next keeps a page's form in memory after leaving it. The key gives each new
 * visit a fresh form, so "New idea" never opens with the last idea's text and
 * discarded changes stay discarded.
 */
export function CraftIdeaForm(props: CraftIdeaFormProps) {
  return <IdeaForm key={useRouter().bfcacheId} {...props} />;
}

function IdeaForm({ idea, products }: CraftIdeaFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [dialog, setDialog] = useState<
    "delete" | "cancel" | "unpublish" | "section" | null
  >(null);
  const [sectionToRemove, setSectionToRemove] = useState(0);
  const [productChoice, setProductChoice] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [slugEdited, setSlugEdited] = useState(Boolean(idea));
  const [materialsText, setMaterialsText] = useState(
    (idea?.materials ?? []).join("\n"),
  );

  const {
    register,
    handleSubmit,
    control,
    reset,
    resetField,
    getValues,
    setValue,
    setError,
    formState: { errors, isDirty: unsaved },
  } = useForm<IdeaFormInput, unknown, IdeaFormData>({
    resolver: zodResolver(ideaFormSchema),
    defaultValues: formDefaults(idea),
    mode: "onBlur",
  });
  const sections = useFieldArray({ control, name: "sections" });
  const productIds = useWatch({ control, name: "productIds" });
  const productsById = new Map(
    products.map((product) => [product.id, product]),
  );
  const unlinked = products.filter(
    (product) => !productIds.includes(product.id),
  );

  useUnsavedChangesWarning(unsaved && !isPending && !leaving);

  // The browser checks the rest first, so the server only refuses the address.
  // The fields are locked while saving, so wait for that to end.
  const slugRefused = errors.slug?.type === "server";
  useEffect(() => {
    if (slugRefused && !isPending)
      document.getElementById("idea-slug")?.focus();
  }, [slugRefused, isPending]);

  function setProducts(next: string[]) {
    setValue("productIds", next, { shouldDirty: true, shouldValidate: true });
  }
  function moveProduct(index: number, by: -1 | 1) {
    const next = [...productIds];
    [next[index], next[index + by]] = [next[index + by]!, next[index]!];
    setProducts(next);
    setAnnouncement(
      `Product ${index + 1} moved to position ${index + by + 1}.`,
    );
    focusSoon(
      `idea-product-${index + by}-${by < 0 ? "up" : "down"}`,
      `idea-product-${index + by}-${by < 0 ? "down" : "up"}`,
    );
  }
  function removeProduct(index: number) {
    setProducts(productIds.filter((_, position) => position !== index));
    setAnnouncement("Product removed.");
    focusSoon(
      `idea-product-${index}-remove`,
      `idea-product-${index - 1}-remove`,
      "idea-add-product",
    );
  }
  function addProduct() {
    if (!productChoice) return;
    setProducts([...productIds, productChoice]);
    setProductChoice("");
    setAnnouncement("Product added.");
    focusSoon("idea-add-product", `idea-product-${productIds.length}-remove`);
  }
  function moveSection(index: number, by: -1 | 1) {
    sections.move(index, index + by);
    setAnnouncement(
      `Section ${index + 1} moved to position ${index + by + 1}.`,
    );
    focusSoon(
      `idea-section-${index + by}-${by < 0 ? "up" : "down"}`,
      `idea-section-${index + by}-${by < 0 ? "down" : "up"}`,
    );
  }
  function removeSection(index: number) {
    sections.remove(index);
    setDialog(null);
    setAnnouncement(`Section ${index + 1} removed.`);
    focusSoon(
      `idea-section-${index}-remove`,
      `idea-section-${index - 1}-remove`,
      "idea-add-section",
    );
  }
  /** Asks first when something has been written in it. */
  function askRemoveSection(index: number) {
    const section = getValues(`sections.${index}`);
    if (!section.heading.trim() && !section.text.trim())
      return removeSection(index);
    setSectionToRemove(index);
    setDialog("section");
  }

  function save(data: IdeaFormData, thenPublish: boolean) {
    startTransition(async () => {
      const result = await saveAdminIdea(data, idea?.id);
      if (!result.success) {
        for (const [field, message] of Object.entries(
          result.fieldErrors ?? {},
        )) {
          setError(field as keyof IdeaFormInput, { type: "server", message });
        }
        toast.error(result.message);
        return;
      }
      reset(data);
      setMaterialsText(data.materials.join("\n"));
      if (idea && thenPublish) {
        const publishing = await publishAdminIdea({ ideaId: idea.id });
        if (publishing.success) toast.success(publishing.message);
        else toast.error(`Saved, but not published. ${publishing.message}`);
      } else {
        toast.success(result.message);
      }
      if (idea) router.refresh();
      else router.push(`/admin/craft-ideas/${result.ideaId}`);
    });
  }

  function run(action: "publish" | "unpublish" | "delete") {
    if (!idea) return;
    const actions = {
      publish: publishAdminIdea,
      unpublish: unpublishAdminIdea,
      delete: deleteAdminIdea,
    };
    startTransition(async () => {
      const result = await actions[action]({ ideaId: idea.id });
      setDialog(null);
      if (!result.success) {
        toast.error(result.message);
        return;
      }
      toast.success(result.message);
      if (action === "delete") {
        setLeaving(true);
        router.push("/admin/craft-ideas");
      } else {
        router.refresh();
      }
    });
  }

  const published = idea?.status === "PUBLISHED";
  const hasErrors = Object.keys(errors).length > 0;

  return (
    <form
      className="space-y-6"
      method="post"
      noValidate
      onSubmit={handleSubmit((data) => save(data, false))}
    >
      {/* Locked while saving, so nothing typed in that moment is lost. */}
      <fieldset className="min-w-0 space-y-6" disabled={isPending}>
        <SectionCard
          actions={
            idea ? <CraftIdeaStatusBadge status={idea.status} /> : undefined
          }
          description="The title and summary also show on the idea's card and in Google."
          title="Basics"
        >
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="idea-title">Title</Label>
              <AdminInput
                aria-describedby={
                  errors.title
                    ? "idea-title-hint idea-title-error"
                    : "idea-title-hint"
                }
                aria-invalid={Boolean(errors.title)}
                id="idea-title"
                maxLength={120}
                {...register("title", {
                  onChange: (event) => {
                    if (!slugEdited) {
                      setValue("slug", slugifyTitle(event.target.value), {
                        shouldDirty: true,
                      });
                    }
                  },
                })}
              />
              <p className="text-muted-foreground text-xs" id="idea-title-hint">
                Under 45 characters is best. Google may cut off longer ones.
              </p>
              <FieldError
                id="idea-title-error"
                message={errors.title?.message}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="idea-slug">Web address</Label>
              <AdminInput
                aria-describedby={
                  errors.slug
                    ? "idea-slug-hint idea-slug-error"
                    : "idea-slug-hint"
                }
                aria-invalid={Boolean(errors.slug)}
                id="idea-slug"
                maxLength={80}
                placeholder="felt-play-set-ideas"
                readOnly={idea?.slugLocked}
                {...register("slug", {
                  onChange: () => {
                    setSlugEdited(true);
                  },
                })}
                className={
                  idea?.slugLocked
                    ? "bg-muted text-muted-foreground"
                    : undefined
                }
              />
              <p className="text-muted-foreground text-xs" id="idea-slug-hint">
                {idea?.slugLocked
                  ? "This idea has been published, so its address stays the same. Links from Google keep working."
                  : "The end of the link: /craft-ideas/… It is made from the title and cannot change after you publish."}
              </p>
              <FieldError id="idea-slug-error" message={errors.slug?.message} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="idea-summary">Short summary</Label>
              <AdminTextarea
                aria-describedby={
                  errors.summary
                    ? "idea-summary-hint idea-summary-error"
                    : "idea-summary-hint"
                }
                aria-invalid={Boolean(errors.summary)}
                id="idea-summary"
                maxLength={240}
                rows={2}
                {...register("summary")}
              />
              <p
                className="text-muted-foreground text-xs"
                id="idea-summary-hint"
              >
                One or two sentences, best under 155 characters. Needed before
                publishing.
              </p>
              <FieldError
                id="idea-summary-error"
                message={errors.summary?.message}
              />
            </div>
          </div>
        </SectionCard>

        {idea ? (
          <CraftIdeaCover
            ideaId={idea.id}
            initialCover={idea.cover}
            altError={errors.coverAlt?.message}
            altField={register("coverAlt")}
            onDeleted={() => resetField("coverAlt", { defaultValue: "" })}
            published={published}
          />
        ) : (
          <SectionCard title="Cover photo">
            <p className="text-muted-foreground text-sm">
              Save the draft first, then add its cover photo.
            </p>
          </SectionCard>
        )}

        <SectionCard
          description="One section for each step. Plain text only. Leave an empty line to start a new paragraph."
          title="Sections"
        >
          <ol className="space-y-4">
            {sections.fields.map((field, index) => {
              const problem = errors.sections?.[index];
              const name = `Section ${index + 1}`;
              return (
                <li className="rounded-[8px] border p-3 sm:p-4" key={field.id}>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">{name}</p>
                    <div className="flex gap-1">
                      <Button
                        aria-label={`Move section ${index + 1} up`}
                        disabled={index === 0}
                        id={`idea-section-${index}-up`}
                        onClick={() => moveSection(index, -1)}
                        size="icon"
                        type="button"
                        variant="ghost"
                      >
                        <ArrowUp aria-hidden="true" />
                      </Button>
                      <Button
                        aria-label={`Move section ${index + 1} down`}
                        disabled={index === sections.fields.length - 1}
                        id={`idea-section-${index}-down`}
                        onClick={() => moveSection(index, 1)}
                        size="icon"
                        type="button"
                        variant="ghost"
                      >
                        <ArrowDown aria-hidden="true" />
                      </Button>
                      <Button
                        aria-label={`Remove section ${index + 1}`}
                        id={`idea-section-${index}-remove`}
                        onClick={() => askRemoveSection(index)}
                        size="icon"
                        type="button"
                        variant="ghost"
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor={`idea-heading-${field.id}`}>
                        Heading{" "}
                        <span className="text-muted-foreground">
                          (optional)
                        </span>
                        <span className="sr-only"> of section {index + 1}</span>
                      </Label>
                      <AdminInput
                        aria-describedby={
                          problem?.heading
                            ? `idea-heading-${field.id}-error`
                            : undefined
                        }
                        aria-invalid={Boolean(problem?.heading)}
                        id={`idea-heading-${field.id}`}
                        maxLength={120}
                        {...register(`sections.${index}.heading`)}
                      />
                      <FieldError
                        id={`idea-heading-${field.id}-error`}
                        message={problem?.heading?.message}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`idea-text-${field.id}`}>
                        Text
                        <span className="sr-only"> of section {index + 1}</span>
                      </Label>
                      <AdminTextarea
                        aria-describedby={
                          problem?.text
                            ? `idea-text-${field.id}-error`
                            : undefined
                        }
                        aria-invalid={Boolean(problem?.text)}
                        id={`idea-text-${field.id}`}
                        maxLength={3000}
                        rows={5}
                        {...register(`sections.${index}.text`)}
                      />
                      <FieldError
                        id={`idea-text-${field.id}-error`}
                        message={problem?.text?.message}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          {sections.fields.length === 0 && (
            <p className="text-muted-foreground text-sm">
              No sections yet. Publishing needs at least one.
            </p>
          )}
          <Button
            className="mt-4"
            disabled={sections.fields.length >= MAX_IDEA_SECTIONS}
            id="idea-add-section"
            onClick={() => sections.append(emptySection)}
            type="button"
            variant="outline"
          >
            <Plus aria-hidden="true" data-icon="inline-start" />
            Add section
          </Button>
        </SectionCard>

        <SectionCard
          description="All optional. Empty ones are not shown."
          title="Details"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="idea-age">Age range</Label>
              <AdminInput
                aria-describedby={
                  errors.ageRange ? "idea-age-error" : undefined
                }
                aria-invalid={Boolean(errors.ageRange)}
                id="idea-age"
                maxLength={80}
                {...register("ageRange")}
              />
              <FieldError
                id="idea-age-error"
                message={errors.ageRange?.message}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="idea-time">Time needed</Label>
              <AdminInput
                aria-describedby={
                  errors.timeNeeded ? "idea-time-error" : undefined
                }
                aria-invalid={Boolean(errors.timeNeeded)}
                id="idea-time"
                maxLength={80}
                placeholder="About 30 minutes"
                {...register("timeNeeded")}
              />
              <FieldError
                id="idea-time-error"
                message={errors.timeNeeded?.message}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="idea-materials">
                Materials{" "}
                <span className="text-muted-foreground">
                  (one on each line)
                </span>
              </Label>
              <Controller
                control={control}
                name="materials"
                render={({ field }) => (
                  <AdminTextarea
                    aria-describedby={
                      errors.materials ? "idea-materials-error" : undefined
                    }
                    aria-invalid={Boolean(errors.materials)}
                    id="idea-materials"
                    onBlur={field.onBlur}
                    onChange={(event) => {
                      setMaterialsText(event.target.value);
                      field.onChange(toLines(event.target.value));
                    }}
                    ref={field.ref}
                    rows={4}
                    value={materialsText}
                  />
                )}
              />
              <FieldError
                id="idea-materials-error"
                message={listMessage(errors.materials)}
              />
            </div>
          </div>
        </SectionCard>

        <SectionCard
          description={`Up to ${MAX_IDEA_PRODUCTS}, shown in this order. Visitors only see the ones that are published.`}
          title="Linked products"
        >
          {productIds.length > 0 && (
            <ol className="mb-4 space-y-2">
              {productIds.map((id, index) => {
                const product = productsById.get(id);
                const title = product?.title ?? "Deleted product";
                return (
                  <li
                    className="flex items-center gap-2 rounded-[8px] border py-1.5 pr-1.5 pl-3"
                    key={id}
                  >
                    <span className="min-w-0 flex-1 text-sm wrap-anywhere">
                      {title}
                      {product && product.status !== "PUBLISHED" && (
                        <span className="text-muted-foreground">
                          {" "}
                          (not in the shop)
                        </span>
                      )}
                    </span>
                    <Button
                      aria-label={`Move ${title} up`}
                      disabled={index === 0}
                      id={`idea-product-${index}-up`}
                      onClick={() => moveProduct(index, -1)}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <ArrowUp aria-hidden="true" />
                    </Button>
                    <Button
                      aria-label={`Move ${title} down`}
                      disabled={index === productIds.length - 1}
                      id={`idea-product-${index}-down`}
                      onClick={() => moveProduct(index, 1)}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <ArrowDown aria-hidden="true" />
                    </Button>
                    <Button
                      aria-label={`Remove ${title}`}
                      id={`idea-product-${index}-remove`}
                      onClick={() => removeProduct(index)}
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </li>
                );
              })}
            </ol>
          )}
          {products.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              There are no products yet. You can link them later.
            </p>
          ) : productIds.length >= MAX_IDEA_PRODUCTS ? (
            <p className="text-muted-foreground text-sm">
              You have linked {MAX_IDEA_PRODUCTS} products. Remove one to add
              another.
            </p>
          ) : unlinked.length > 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor="idea-add-product">Add a product</Label>
              <div className="flex gap-2">
                <AdminSelect
                  aria-describedby={
                    errors.productIds ? "idea-products-error" : undefined
                  }
                  aria-invalid={Boolean(errors.productIds)}
                  className="min-w-0 flex-1"
                  id="idea-add-product"
                  onChange={(event) => setProductChoice(event.target.value)}
                  value={productChoice}
                >
                  <option value="">Choose a product…</option>
                  {unlinked.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.title}
                      {product.status === "PUBLISHED"
                        ? ""
                        : " (not in the shop)"}
                    </option>
                  ))}
                </AdminSelect>
                <Button
                  disabled={!productChoice}
                  onClick={addProduct}
                  type="button"
                  variant="outline"
                >
                  Add
                </Button>
              </div>
            </div>
          ) : null}
          <FieldError
            id="idea-products-error"
            message={listMessage(errors.productIds)}
          />
        </SectionCard>
      </fieldset>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <div className="bg-card shadow-card sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-2 border-t p-3 sm:bottom-4 sm:mx-0 sm:rounded-[12px] sm:border">
        {hasErrors && (
          <p className="text-destructive w-full text-xs" role="alert">
            Some fields need attention. Check the messages above.
          </p>
        )}
        {unsaved && (
          <span className="text-muted-foreground mr-auto text-xs">
            Unsaved changes
          </span>
        )}
        <Button disabled={isPending} type="submit">
          {isPending ? "Saving…" : idea ? "Save changes" : "Create draft"}
        </Button>
        {idea && (
          <>
            <Link
              className={buttonVariants({ variant: "outline" })}
              href={`/admin/craft-ideas/${idea.id}/preview`}
            >
              Preview
            </Link>
            {published ? (
              <Button
                disabled={isPending}
                onClick={() => setDialog("unpublish")}
                type="button"
                variant="outline"
              >
                Unpublish
              </Button>
            ) : (
              <Button
                disabled={isPending}
                onClick={() =>
                  unsaved
                    ? void handleSubmit((data) => save(data, true))()
                    : run("publish")
                }
                type="button"
                variant="outline"
              >
                {unsaved ? "Save and publish" : "Publish"}
              </Button>
            )}
            <Button
              disabled={isPending}
              onClick={() => setDialog("delete")}
              type="button"
              variant="destructive"
            >
              Delete
            </Button>
          </>
        )}
        <Button
          disabled={isPending}
          onClick={() =>
            unsaved ? setDialog("cancel") : router.push("/admin/craft-ideas")
          }
          type="button"
          variant="ghost"
        >
          {unsaved ? "Cancel" : "Back to list"}
        </Button>
      </div>

      <Dialog
        onOpenChange={(open) => !open && setDialog(null)}
        open={dialog !== null}
      >
        <DialogContent className="sm:max-w-md">
          {dialog === "delete" && (
            <ConfirmDialog
              busy={isPending}
              confirm={isPending ? "Deleting…" : "Delete forever"}
              description={`This permanently deletes “${idea?.title}” and its photo. Linked products are not changed. This cannot be undone.`}
              keep="Keep idea"
              onConfirm={() => run("delete")}
              title="Delete idea"
            />
          )}
          {dialog === "unpublish" && (
            <ConfirmDialog
              busy={isPending}
              confirm={isPending ? "Unpublishing…" : "Unpublish"}
              description="Visitors will no longer see this idea. Links to it, also from Google, will show “not found” until you publish it again."
              keep="Keep published"
              onConfirm={() => run("unpublish")}
              title="Unpublish idea"
            />
          )}
          {dialog === "section" && (
            <ConfirmDialog
              busy={false}
              confirm="Remove section"
              description="What you wrote in this section will be removed."
              keep="Keep section"
              onConfirm={() => removeSection(sectionToRemove)}
              title={`Remove section ${sectionToRemove + 1}?`}
            />
          )}
          {dialog === "cancel" && (
            <ConfirmDialog
              busy={isPending}
              confirm="Discard changes"
              description="You have changes that have not been saved. Leaving this page will discard them."
              keep="Keep editing"
              onConfirm={() => {
                setDialog(null);
                setLeaving(true);
                router.push("/admin/craft-ideas");
              }}
              title="Discard unsaved changes?"
            />
          )}
        </DialogContent>
      </Dialog>
    </form>
  );
}

function ConfirmDialog({
  title,
  description,
  keep,
  confirm,
  busy,
  onConfirm,
}: {
  title: string;
  description: string;
  keep: string;
  confirm: string;
  busy: boolean;
  onConfirm: () => void;
}) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="wrap-anywhere">
          {description}
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <DialogClose
          render={<Button disabled={busy} type="button" variant="outline" />}
        >
          {keep}
        </DialogClose>
        <Button
          disabled={busy}
          onClick={onConfirm}
          type="button"
          variant="destructive"
        >
          {confirm}
        </Button>
      </DialogFooter>
    </>
  );
}
