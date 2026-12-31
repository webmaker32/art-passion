/**
 * The environment name on Sentry reports. Only Vercel sets VERCEL_ENV, so a
 * production build started on a computer reports as "local" and never mixes
 * with errors from the live shop.
 */
export function sentryEnvironment(env: {
  VERCEL_ENV?: string;
  NODE_ENV?: string;
}): string {
  const vercel = env.VERCEL_ENV?.trim();
  if (vercel) return vercel;
  return !env.NODE_ENV || env.NODE_ENV === "production" ? "local" : env.NODE_ENV;
}
