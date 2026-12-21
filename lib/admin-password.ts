import { createHash, timingSafeEqual } from "node:crypto";
import { overLimit, type CounterStore } from "@/lib/rate-limit";

/**
 * The admin's password sign-in, beside Google. The password is never in the
 * code: it is ADMIN_PASSWORD in the deployment's environment, and without it
 * the password form is not shown and every attempt is refused. A successful
 * sign-in is the ADMIN_EMAIL account, so it carries exactly the admin's
 * rights and nothing more.
 */
export const ADMIN_PROVIDER = "admin-password";

/** Tries per client address per minute, and across all clients per minute. */
export const TRIES_PER_IP = 5;
export const TRIES_TOTAL = 30;

export function adminPassword(env: NodeJS.ProcessEnv = process.env): string | null {
  return env.ADMIN_PASSWORD || null;
}

/** Constant-time comparison: hashing first makes both sides the same length. */
export function passwordMatches(input: unknown, expected: string | null): boolean {
  if (typeof input !== "string" || !input || !expected) return false;
  const a = createHash("sha256").update(input).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** The client address Vercel reports, for the per-address limit. */
export function clientIp(headers: Headers | undefined): string {
  const real = headers?.get("x-real-ip");
  if (real) return real.trim();
  const fwd = headers?.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || "unknown";
}

/**
 * Checks one attempt. Counts it against both limits before comparing, so a
 * guesser is slowed whether or not the guess is right. Returns the admin user
 * on success, null otherwise.
 */
export async function authorizeAdmin(
  password: unknown,
  ip: string,
  admin: string | null,
  expected: string | null,
  store: CounterStore | null,
): Promise<{ id: string; email: string; name: string } | null> {
  if (!admin || !expected) return null;
  const perIp = await overLimit(store, `admin-login:${ip}`, TRIES_PER_IP);
  const total = await overLimit(store, "admin-login:all", TRIES_TOTAL);
  if (perIp.limited || total.limited) return null;
  if (!passwordMatches(password, expected)) return null;
  return { id: admin, email: admin, name: "Admin" };
}
