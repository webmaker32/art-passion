"use client";

import { useRef, useState, useTransition, type ChangeEvent } from "react";
import Image from "next/image";
import { toast } from "sonner";
import { deleteAdminIdeaCover, updateAdminIdeaCoverAlt } from "@/actions/admin-craft-ideas";
import { SectionCard } from "@/components/admin/admin-cards";
import { AdminInput } from "@/components/admin/admin-controls";
import { Button } from "@/components/ui/button";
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
import {
  IDEA_ALT_MAX,
  type IdeaCover,
  type IdeaCoverUploadResult,
} from "@/lib/craft-idea-schema";
import { isUnoptimizedImageSrc } from "@/lib/image-src";
import { ALLOWED_MIME_TYPES, IMAGE_SIZE_MESSAGE, validateImageFile } from "@/lib/image-upload";

/** Exported for tests. Hosting errors may not be JSON, so every failure is caught. */
export async function uploadIdeaCover(ideaId: string, file: File): Promise<IdeaCoverUploadResult> {
  const fail = (message: string): IdeaCoverUploadResult => ({
    success: false,
    code: "upload_failed",
    message,
  });
  const form = new FormData();
  form.append("ideaId", ideaId);
  form.append("file", file);
  let response: Response;
  try {
    response = await fetch("/admin/api/craft-ideas/cover", {
      method: "POST",
      headers: { "X-Admin-Upload": "1" },
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    return fail("The upload did not finish. Reload the page before trying again.");
  }
  if (response.status === 413) return fail(IMAGE_SIZE_MESSAGE);
  try {
    const result: IdeaCoverUploadResult = await response.json();
    if (result.success ? typeof result.cover?.url === "string" : typeof result.message === "string") {
      return result;
    }
  } catch {
    // Not JSON: use the general message below.
  }
  return fail("Image upload failed. Please try again.");
}

/** The cover photo saves on its own, straight away, like product photos. */
export function CraftIdeaCover({
  ideaId,
  initialCover,
  published,
  onUnsavedAltChange,
}: {
  ideaId: string;
  initialCover: IdeaCover | null;
  published: boolean;
  /** Lets the form warn about a photo description that is not saved yet. */
  onUnsavedAltChange: (unsaved: boolean) => void;
}) {
  const [cover, setCover] = useState(initialCover);
  const [alt, setAlt] = useState(initialCover?.alt ?? "");
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const busy = uploading || isPending;

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // allow picking the same file again
    if (!file) return;
    const reason = validateImageFile(file.type, file.size);
    if (reason) {
      setError(reason);
      return;
    }
    setError(null);
    setUploading(true);
    const replacing = cover !== null;
    const result = await uploadIdeaCover(ideaId, file);
    setUploading(false);
    if (!result.success) {
      setError(result.message);
      return;
    }
    setCover(result.cover);
    toast.success(
      replacing ? "Photo replaced. Check that the description still fits." : "Photo added. Now describe it.",
    );
  }

  function changeAlt(value: string) {
    setAlt(value);
    onUnsavedAltChange(value.trim() !== (cover?.alt ?? ""));
  }

  function saveAlt() {
    const next = alt.trim();
    if (!cover || next === cover.alt) return;
    startTransition(async () => {
      const result = await updateAdminIdeaCoverAlt({ ideaId, alt: next });
      if (!result.success) {
        setError(result.message);
        return;
      }
      setError(null);
      setCover({ ...cover, alt: next });
      onUnsavedAltChange(false);
      toast.success(result.message);
    });
  }

  function deleteCover() {
    startTransition(async () => {
      const result = await deleteAdminIdeaCover({ ideaId });
      setConfirmDelete(false);
      if (!result.success) {
        setError(result.message);
        return;
      }
      setError(null);
      setCover(null);
      setAlt("");
      onUnsavedAltChange(false);
      toast.success(result.message);
    });
  }

  return (
    <SectionCard
      actions={
        <>
          <input
            accept={ALLOWED_MIME_TYPES.join(",")}
            aria-label={cover ? "Choose a new cover photo" : "Choose a cover photo"}
            className="sr-only"
            disabled={busy}
            onChange={handleFile}
            ref={inputRef}
            tabIndex={-1}
            type="file"
          />
          <Button
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            ref={chooseRef}
            type="button"
            variant={cover ? "outline" : "default"}
          >
            {uploading ? "Uploading…" : cover ? "Replace photo" : "Add photo"}
          </Button>
        </>
      }
      description="JPEG, PNG or WebP, up to 4 MB. A wide photo looks best. It saves straight away."
      title="Cover photo"
    >
      <div className="space-y-4">
        {error && (
          <p className="text-destructive text-sm" role="alert">
            {error}
          </p>
        )}
        {cover ? (
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="bg-muted relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded-[8px] sm:w-56">
              <Image
                alt={cover.alt || "Cover photo"}
                className="object-cover"
                fill
                sizes="(max-width: 640px) 100vw, 224px"
                src={cover.url}
                unoptimized={isUnoptimizedImageSrc(cover.url)}
              />
            </div>
            <div className="min-w-0 flex-1 space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="idea-cover-alt">Photo description</Label>
                <AdminInput
                  aria-describedby="idea-cover-alt-hint"
                  disabled={busy}
                  id="idea-cover-alt"
                  maxLength={IDEA_ALT_MAX}
                  onChange={(event) => changeAlt(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      saveAlt();
                    }
                  }}
                  value={alt}
                />
                <p className="text-muted-foreground text-xs" id="idea-cover-alt-hint">
                  Say what the photo shows, for people who cannot see it. Needed before publishing.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={busy || alt.trim() === cover.alt}
                  onClick={saveAlt}
                  type="button"
                  variant="outline"
                >
                  Save description
                </Button>
                {!published && (
                  <Button
                    disabled={busy}
                    onClick={() => setConfirmDelete(true)}
                    type="button"
                    variant="destructive"
                  >
                    Delete photo
                  </Button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-muted-foreground rounded-[8px] border border-dashed p-4 text-center text-sm">
            No photo yet. An idea needs one before it can be published.
          </p>
        )}
      </div>

      <Dialog onOpenChange={setConfirmDelete} open={confirmDelete}>
        <DialogContent className="sm:max-w-md" finalFocus={chooseRef}>
          <DialogHeader>
            <DialogTitle>Delete the cover photo?</DialogTitle>
            <DialogDescription>
              This removes the photo and its description. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button disabled={busy} type="button" variant="outline" />}>
              Keep photo
            </DialogClose>
            <Button disabled={busy} onClick={deleteCover} type="button" variant="destructive">
              {isPending ? "Deleting…" : "Delete photo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}
