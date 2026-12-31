import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sentryEnvironment } from "@/lib/sentry-environment";

describe("sentryEnvironment", () => {
  it("never calls a build on this computer production", () => {
    expect(sentryEnvironment({ NODE_ENV: "production" })).toBe("local");
    expect(sentryEnvironment({ NODE_ENV: "production", VERCEL_ENV: " " })).toBe("local");
    expect(sentryEnvironment({})).toBe("local");
  });

  it("keeps Vercel's own names, so live errors stay production", () => {
    for (const name of ["production", "preview"]) {
      expect(sentryEnvironment({ NODE_ENV: "production", VERCEL_ENV: name })).toBe(name);
    }
  });

  it("keeps development separate", () => {
    expect(sentryEnvironment({ NODE_ENV: "development" })).toBe("development");
  });

  it("is used by the server, edge and browser reports", () => {
    // The browser cannot read VERCEL_ENV: the build has to pass the name on.
    expect(readFileSync("next.config.ts", "utf8")).toContain(
      "NEXT_PUBLIC_SENTRY_ENVIRONMENT: sentryEnvironment(process.env)",
    );
    expect(readFileSync("instrumentation-client.ts", "utf8")).toContain(
      "environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT",
    );
    for (const file of ["sentry.server.config.ts", "sentry.edge.config.ts"]) {
      expect(readFileSync(file, "utf8")).toContain("environment: sentryEnvironment({");
    }
  });
});
