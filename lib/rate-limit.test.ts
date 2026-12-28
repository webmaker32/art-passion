import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { allowCustomerEmail, consumeRateLimit, consumeTrackOrderRateLimit, rateLimitIp, resetRateLimit } from "@/lib/rate-limit";

function headersFor(ip: string): Headers {
  return new Headers({ "x-forwarded-for": `${ip}, 10.0.0.1` });
}

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("allowCustomerEmail", () => {
  it("allows 5 an hour to one address and 200 a day for the shop", async () => {
    for (let sent = 0; sent < 5; sent++) {
      expect(await allowCustomerEmail("Same@example.com")).toBe(true);
    }
    expect(await allowCustomerEmail("same@example.com ")).toBe(false);
    // The refused one did not use up the shop's day: 195 are left.
    for (let sent = 0; sent < 195; sent++) {
      expect(await allowCustomerEmail(`person${sent}@example.com`)).toBe(true);
    }
    expect(await allowCustomerEmail("one-more@example.com")).toBe(false);
  });
});

describe("consumeRateLimit (in-memory fallback without Upstash env)", () => {
  it("allows requests under the checkout limit and blocks over it", async () => {
    const headers = headersFor("203.0.113.10");
    for (let attempt = 0; attempt < 5; attempt++) {
      const result = await consumeRateLimit("checkout", { requestHeaders: headers });
      expect(result.allowed).toBe(true);
      expect(result.backend).toBe("memory");
    }
    const blocked = await consumeRateLimit("checkout", { requestHeaders: headers });
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("keeps limits per IP and per policy", async () => {
    const first = headersFor("203.0.113.20");
    for (let attempt = 0; attempt < 5; attempt++) await consumeRateLimit("adminLogin", { requestHeaders: first });
    expect((await consumeRateLimit("adminLogin", { requestHeaders: first })).allowed).toBe(false);
    expect((await consumeRateLimit("adminLogin", { requestHeaders: headersFor("203.0.113.21") })).allowed).toBe(true);
    expect((await consumeRateLimit("search", { requestHeaders: first })).allowed).toBe(true);
  });

  it("limits admin logins per email even from a new IP", async () => {
    const email = "someone@example.com";
    for (let attempt = 0; attempt < 5; attempt++) {
      await consumeRateLimit("adminLogin", { requestHeaders: headersFor(`198.51.100.${attempt}`), email });
    }
    const blocked = await consumeRateLimit("adminLogin", { requestHeaders: headersFor("198.51.100.99"), email });
    expect(blocked.allowed).toBe(false);
    expect(blocked.backend).toBe("memory");
  });

  it("limits customer logins per email even from a new IP", async () => {
    const email = "customer@example.com";
    for (let attempt = 0; attempt < 5; attempt++) {
      await consumeRateLimit("customerLogin", { requestHeaders: headersFor(`198.51.100.${10 + attempt}`), email });
    }
    expect(
      (await consumeRateLimit("customerLogin", { requestHeaders: headersFor("198.51.100.98"), email })).allowed,
    ).toBe(false);
  });

  it("allows 3 reset links an hour per email, even from new connections", async () => {
    const ask = (last: number) =>
      consumeRateLimit("passwordReset", { requestHeaders: headersFor(`198.51.100.${last}`), email: "Reset-Me@example.com" });
    for (let attempt = 0; attempt < 3; attempt++) {
      expect((await ask(20 + attempt)).allowed).toBe(true);
    }
    const blocked = await ask(97);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(3500);
  });

  it("allows 10 reset links an hour from one shared connection", async () => {
    const requestHeaders = headersFor("203.0.113.200");
    for (let person = 0; person < 10; person++) {
      expect((await consumeRateLimit("passwordReset", { requestHeaders, email: `person${person}@example.com` })).allowed).toBe(true);
    }
    expect((await consumeRateLimit("passwordReset", { requestHeaders, email: "person11@example.com" })).allowed).toBe(false);
    // Someone who already has a link can still save their new password.
    expect((await consumeRateLimit("passwordResetSubmit", { requestHeaders })).allowed).toBe(true);
  });

  it("keeps customer and admin login budgets apart", async () => {
    const email = "both@example.com";
    for (let attempt = 0; attempt < 5; attempt++) {
      await consumeRateLimit("customerLogin", { requestHeaders: headersFor(`198.51.100.${30 + attempt}`), email });
    }
    expect(
      (await consumeRateLimit("adminLogin", { requestHeaders: headersFor("198.51.100.40"), email })).allowed,
    ).toBe(true);
  });

  it("warns only once when the in-memory fallback kicks in", async () => {
    vi.resetModules();
    vi.mocked(console.warn).mockClear();
    const fresh = await import("@/lib/rate-limit");
    await fresh.consumeRateLimit("search", { requestHeaders: headersFor("203.0.113.70") });
    await fresh.consumeRateLimit("search", { requestHeaders: headersFor("203.0.113.71") });
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it("peek does not consume a slot", async () => {
    const headers = headersFor("203.0.113.30");
    for (let attempt = 0; attempt < 3; attempt++) {
      expect((await consumeRateLimit("checkout", { requestHeaders: headers, peek: true })).allowed).toBe(true);
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      expect((await consumeRateLimit("checkout", { requestHeaders: headers })).allowed).toBe(true);
    }
  });

  it("reset clears the IP and email budgets after a successful sign-in", async () => {
    const headers = headersFor("203.0.113.50");
    const email = "reset@example.com";
    for (let attempt = 0; attempt < 5; attempt++) {
      await consumeRateLimit("adminLogin", { requestHeaders: headers, email });
    }
    expect((await consumeRateLimit("adminLogin", { requestHeaders: headers, email })).allowed).toBe(false);

    await resetRateLimit("adminLogin", { requestHeaders: headers, email });

    expect((await consumeRateLimit("adminLogin", { requestHeaders: headers, email })).allowed).toBe(true);
    // The email budget is cleared too, even from a different IP.
    expect((await consumeRateLimit("adminLogin", { requestHeaders: headersFor("203.0.113.51"), email })).allowed).toBe(true);
  });
});

describe("tracking rate limits", () => {
  it("allows ten attempts per IP even when the order number changes", async () => {
    const headers = headersFor("203.0.113.200");
    for (let index = 0; index < 10; index++) {
      expect((await consumeTrackOrderRateLimit(headers, `AP-2026-8${index}00`)).allowed).toBe(true);
    }
    expect((await consumeTrackOrderRateLimit(headers, "AP-2026-8999")).allowed).toBe(false);
  });
  it("blocks a sixth attempt per canonical order number across IPs", async () => {
    for (let index = 0; index < 5; index++) {
      expect((await consumeTrackOrderRateLimit(headersFor(`198.51.100.${200 + index}`), " ap-2026-9998 ")).allowed).toBe(true);
    }
    const result = await consumeTrackOrderRateLimit(headersFor("198.51.100.220"), "AP-2026-9998");
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBeGreaterThan(0);
    expect(result.retryAfterSeconds).toBeLessThanOrEqual(900);
  });
  it("allows another attempt after the fifteen-minute window expires", async () => {
    vi.useFakeTimers();
    try {
      const headers = headersFor("203.0.113.230");
      for (let index = 0; index < 5; index++) await consumeTrackOrderRateLimit(headers, "AP-2026-9997");
      expect((await consumeTrackOrderRateLimit(headers, "AP-2026-9997")).allowed).toBe(false);
      vi.advanceTimersByTime(900_001);
      expect((await consumeTrackOrderRateLimit(headers, "AP-2026-9997")).allowed).toBe(true);
    } finally { vi.useRealTimers(); }
  });
});

describe("rateLimitIp", () => {
  it("uses only the first forwarded value and falls back to unknown", () => {
    expect(rateLimitIp(headersFor("203.0.113.40"))).toBe("203.0.113.40");
    expect(rateLimitIp(new Headers())).toBe("unknown");
  });
});
