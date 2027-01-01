// @vitest-environment node
// Node's own FormData and multipart parser are needed; see the product upload test.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { mocks } = vi.hoisted(() => ({
  mocks: {
    authorized: true,
    findUnique: vi.fn(),
    uploadImage: vi.fn(),
    destroyImage: vi.fn(),
    commitIdeaCover: vi.fn(),
    revalidate: vi.fn(),
  },
}));
vi.mock("@/lib/admin-auth", () => ({
  assertAdmin: async () => ({ authorized: mocks.authorized }),
}));
vi.mock("@/lib/db", () => ({ prisma: { craftIdea: { findUnique: mocks.findUnique } } }));
vi.mock("@/lib/storage", () => ({
  storage: { uploadImage: mocks.uploadImage, destroyImage: mocks.destroyImage },
}));
vi.mock("@/lib/craft-ideas", () => ({ commitIdeaCover: mocks.commitIdeaCover }));
vi.mock("@/lib/catalog-cache", () => ({ revalidateCraftIdeasCache: mocks.revalidate }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logger: { warn: vi.fn() } }));

import { POST } from "@/app/admin/api/craft-ideas/cover/route";

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const asset = { publicId: "art-passion/craft-ideas/new", url: "https://res.cloudinary.com/test-cloud/new.jpg" };
const cover = { url: asset.url, alt: "" };

function upload({ origin = "https://shop.test", bytes = jpeg } = {}) {
  const body = new FormData();
  body.append("ideaId", "idea-1");
  body.append("file", new File([bytes], "photo.jpg", { type: "image/jpeg" }));
  return POST(
    new Request("https://shop.test/admin/api/craft-ideas/cover", {
      method: "POST",
      headers: { origin, "x-admin-upload": "1" },
      body,
    }),
  );
}

/** The idea exists; `committed` is what the check after a failed save finds. */
function ideaFound(committed: { id: string } | null = null) {
  mocks.findUnique.mockImplementation(async ({ where }) =>
    where.coverPublicId ? committed : { id: "idea-1" },
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.authorized = true;
  ideaFound();
  mocks.uploadImage.mockResolvedValue(asset);
  mocks.destroyImage.mockResolvedValue({ ok: true });
  mocks.commitIdeaCover.mockResolvedValue(cover);
});

describe("craft idea cover upload", () => {
  it("answers 401 without a login, and uploads and saves nothing", async () => {
    mocks.authorized = false;
    const response = await upload();
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ success: false, code: "unauthenticated" });
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.uploadImage).not.toHaveBeenCalled();
    expect(mocks.commitIdeaCover).not.toHaveBeenCalled();
  });

  it("refuses other sites, files that are not images and unknown ideas before uploading", async () => {
    expect((await upload({ origin: "https://evil.test" })).status).toBe(403);
    expect((await upload({ bytes: new TextEncoder().encode("not an image") })).status).toBe(415);
    mocks.findUnique.mockResolvedValue(null);
    expect((await upload()).status).toBe(404);
    expect(mocks.uploadImage).not.toHaveBeenCalled();
  });

  it("stores the photo in the craft ideas folder without its metadata", async () => {
    const response = await upload();
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ success: true, cover });
    expect(mocks.uploadImage).toHaveBeenCalledWith(jpeg, "image/jpeg", {
      folder: "art-passion/craft-ideas",
      stripMetadata: true,
    });
    expect(mocks.commitIdeaCover).toHaveBeenCalledWith("idea-1", asset);
    expect(mocks.revalidate).toHaveBeenCalledTimes(1);
    expect(mocks.destroyImage).not.toHaveBeenCalled();
  });

  it("removes the new photo when the idea was deleted meanwhile", async () => {
    mocks.commitIdeaCover.mockResolvedValue(null);
    expect((await upload()).status).toBe(404);
    expect(mocks.destroyImage.mock.calls).toEqual([[asset.publicId]]);
  });

  it("removes the new photo when the save definitely failed", async () => {
    mocks.commitIdeaCover.mockRejectedValue(new Error("rolled back"));
    expect((await upload()).status).toBe(503);
    expect(mocks.destroyImage.mock.calls).toEqual([[asset.publicId]]);
  });

  it("keeps the new photo when the save went through or cannot be checked", async () => {
    mocks.commitIdeaCover.mockRejectedValue(new Error("connection lost"));
    ideaFound({ id: "idea-1" });
    expect((await upload()).status).toBe(503);

    mocks.findUnique.mockImplementation(async ({ where }) => {
      if (where.coverPublicId) throw new Error("database down");
      return { id: "idea-1" };
    });
    expect((await upload()).status).toBe(503);
    expect(mocks.destroyImage).not.toHaveBeenCalled();
  });

  it("keeps a saved photo when the page cache cannot be refreshed", async () => {
    mocks.revalidate.mockImplementation(() => {
      throw new Error("cache down");
    });
    expect((await upload()).status).toBe(201);
    expect(mocks.destroyImage).not.toHaveBeenCalled();
  });
});
