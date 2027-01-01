import { createHash, timingSafeEqual } from "node:crypto";
import { deleteExpiredRecords, listExpiredRecords } from "@/lib/data-retention";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

export const maxDuration = 60;

const responseHeaders = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };
const MIN_SECRET_LENGTH = 32;

function isAllowed(request: Request): boolean {
  const header = request.headers.get("authorization") ?? "";
  const secret = env.CRON_SECRET;
  // No secret, or a weak one: the clean-up is switched off.
  if (!secret || secret.length < MIN_SECRET_LENGTH) return false;
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(header), hash(`Bearer ${secret}`));
}

/**
 * Vercel calls this once a day (vercel.json) and sends CRON_SECRET. By default
 * it only shows the order and request numbers it would delete. It deletes them
 * only when CLEANUP_DELETE is exactly "on". It never answers with customer details.
 */
export async function GET(request: Request): Promise<Response> {
  if (!isAllowed(request)) {
    return Response.json({ ok: false }, { status: 401, headers: responseHeaders });
  }
  try {
    if (env.CLEANUP_DELETE !== "on") {
      const preview = await listExpiredRecords();
      return Response.json({ ok: true, mode: "show-only", ...preview }, { headers: responseHeaders });
    }
    const result = await deleteExpiredRecords();
    const ok = result.failed === 0;
    return Response.json({ ok, mode: "delete", ...result }, { status: ok ? 200 : 500, headers: responseHeaders });
  } catch {
    logger.error("cleanup_incomplete");
    return Response.json({ ok: false }, { status: 500, headers: responseHeaders });
  }
}
