import { createHash } from "node:crypto";

/**
 * The key Auth.js signs session cookies with.
 *
 * AUTH_SECRET wins when set. Without it, the key is derived from
 * AUTH_GOOGLE_SECRET, which is already a secret only this deployment holds, so
 * a deployment needs one secret pasted into Vercel rather than two. The label
 * keeps the derived key from equalling the Google secret itself. With neither
 * set it returns undefined and Auth.js refuses to run, which fails closed.
 */
export function authSecret(env: Record<string, string | undefined> = process.env): string | undefined {
  const explicit = env.AUTH_SECRET?.trim();
  if (explicit) return explicit;
  const google = env.AUTH_GOOGLE_SECRET?.trim();
  if (!google) return undefined;
  return createHash("sha256").update(`project-ophanim/auth-secret:${google}`).digest("hex");
}
