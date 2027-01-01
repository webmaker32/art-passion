import fs from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ cleanup: vi.fn(), list: vi.fn() }));
vi.mock("@/lib/data-retention", () => ({
  deleteExpiredRecords: mocks.cleanup,
  listExpiredRecords: mocks.list,
}));

import { GET } from "@/app/api/cron/cleanup/route";
import { env } from "@/lib/env";

const mutableEnv = env as unknown as Record<string, string | undefined>;
const secret = "test-only-secret-".repeat(3);
const call = (authorization?: string) =>
  GET(
    new Request("https://shop.test/api/cron/cleanup", {
      headers: authorization ? { authorization } : {},
    }),
  );
const preview = {
  ordersToDelete: ["AP-2026-0001"],
  requestsToDelete: ["CR-2026-ABCDEF"],
  unfinishedOrdersKept: 0,
};
const clean = { ordersDeleted: 1, requestsDeleted: 0, failed: 0, unfinishedOrdersKept: 0 };

beforeEach(() => {
  mocks.cleanup.mockReset().mockResolvedValue(clean);
  mocks.list.mockReset().mockResolvedValue(preview);
  mutableEnv.CRON_SECRET = secret;
  mutableEnv.CLEANUP_DELETE = "on";
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/cron/cleanup", () => {
  it.each([undefined, "Bearer wrong", secret, "Bearer "])(
    "refuses a call without the right secret (%s)",
    async (header) => {
      for (const mode of ["on", undefined]) {
        mutableEnv.CLEANUP_DELETE = mode;
        const response = await call(header);
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({ ok: false });
      }
      expect(mocks.cleanup).not.toHaveBeenCalled();
      expect(mocks.list).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, "", "short"])("is switched off when the secret is %j", async (value) => {
    mutableEnv.CRON_SECRET = value;
    expect((await call(`Bearer ${value}`)).status).toBe(401);
    expect((await call()).status).toBe(401);
    expect(mocks.cleanup).not.toHaveBeenCalled();
  });

  it.each([undefined, "", "off", "true", "yes", "1", "ON", "delete"])(
    "only shows the numbers when CLEANUP_DELETE is %j",
    async (value) => {
      mutableEnv.CLEANUP_DELETE = value;
      const response = await call(`Bearer ${secret}`);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true, mode: "show-only", ...preview });
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(mocks.cleanup).not.toHaveBeenCalled();
    },
  );

  it("deletes only when CLEANUP_DELETE is on, and answers with counts only", async () => {
    const response = await call(`Bearer ${secret}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, mode: "delete", ...clean });
    expect(mocks.list).not.toHaveBeenCalled();
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("answers 500 when something could not be deleted or the run failed", async () => {
    mocks.cleanup.mockResolvedValueOnce({ ...clean, failed: 1 });
    expect((await call(`Bearer ${secret}`)).status).toBe(500);
    mocks.cleanup.mockRejectedValueOnce(new Error("connection string leaked here"));
    const failed = await call(`Bearer ${secret}`);
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({ ok: false });
  });

  it("is called once a day by Vercel, the most the free plan allows", () => {
    const { crons } = JSON.parse(fs.readFileSync("vercel.json", "utf8"));
    expect(crons).toEqual([{ path: "/api/cron/cleanup", schedule: "0 22 * * *" }]);
  });
});
