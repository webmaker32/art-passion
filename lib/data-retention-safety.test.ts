import fs from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const REQUEST_PHOTO = "art-passion/custom-requests/photo-1";

// A database that records every call on every table, so a write to a table the
// clean-up must not touch cannot go unnoticed.
const recorded = vi.hoisted(() => ({ calls: [] as string[], photos: [] as string[] }));

vi.mock("@/lib/db", () => {
  const answers: Record<string, unknown> = {
    "order.findMany": [{ id: "o1", orderNumber: "AP-2026-0001" }],
    "customRequest.findMany": [{ id: "r1", reference: "CR-2026-ABCDEF" }],
    "customRequest.findFirst": { id: "r1", images: [{ publicId: "art-passion/custom-requests/photo-1" }] },
    "order.count": 0,
  };
  const table = (model: string) =>
    new Proxy({}, {
      get: (_, method) => async () => {
        const call = `${model}.${String(method)}`;
        recorded.calls.push(call);
        return answers[call] ?? { count: 1 };
      },
    });
  const prisma: unknown = new Proxy({}, {
    get: (_, name) =>
      name === "$transaction"
        ? (run: (client: unknown) => unknown) => run(prisma)
        : table(String(name)),
  });
  return { prisma };
});
vi.mock("@/lib/storage", () => ({
  storage: {
    destroyImage: async (publicId: string) => {
      recorded.photos.push(publicId);
      return { ok: true };
    },
  },
}));

import { deleteExpiredRecords, listExpiredRecords } from "@/lib/data-retention";

const writes = () => recorded.calls.filter((call) => !/\.(find\w+|count)$/.test(call));

beforeEach(() => {
  recorded.calls = [];
  recorded.photos = [];
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("what the clean-up can never touch", () => {
  it("writes nothing and deletes no photo in show-only mode", async () => {
    await listExpiredRecords();
    expect(recorded.calls).not.toEqual([]);
    expect(writes()).toEqual([]);
    expect(recorded.photos).toEqual([]);
  });

  it("only writes to orders, requests and their email records: never customers or products", async () => {
    const result = await deleteExpiredRecords();
    expect(result).toMatchObject({ ordersDeleted: 1, requestsDeleted: 1, failed: 0 });
    expect([...new Set(writes())].sort()).toEqual([
      "customRequest.deleteMany",
      "emailLog.deleteMany",
      "order.delete",
      "order.updateMany",
      "orderItem.deleteMany",
    ]);
  });

  it("only deletes photos that belong to the deleted request, never product photos", async () => {
    await deleteExpiredRecords();
    expect([...new Set(recorded.photos)]).toEqual([REQUEST_PHOTO]);
  });

  it("has no database rule that deletes anything else along with an order or request", () => {
    const schema = fs.readFileSync("prisma/schema.prisma", "utf8");
    const dependants = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)]
      .filter(([, , body]) =>
        /^\s*\w+\s+(Order|OrderItem|CustomRequest|EmailLog)\??\s+@relation\(.*onDelete: Cascade/m.test(body),
      )
      .map(([, name]) => name);
    expect(dependants.sort()).toEqual(["CustomRequestImage", "OrderEvent"]);
  });
});
