import { createHmac, timingSafeEqual } from "node:crypto";
import { normalizeGmail } from "@/lib/auth-access";

/**
 * A short signed token naming a Gmail address that Google has just verified
 * at a refused sign-in. It carries the address to the public request-access
 * page, so that page can only file a request for someone who really signed in
 * with that account, never for an address typed into a URL.
 */
const TTL_MS = 60 * 60 * 1000;

const sign = (body: string, secret: string) =>
  createHmac("sha256", secret).update(body).digest("base64url");

export function requestToken(email: string, secret: string, now = Date.now()): string {
  const body = Buffer.from(`${email}|${now}`).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

export function readRequestToken(
  token: unknown,
  secret: string | undefined,
  now = Date.now(),
): string | null {
  if (typeof token !== "string" || !secret) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = Buffer.from(sign(body, secret));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const [email, at] = Buffer.from(body, "base64url").toString().split("|");
  if (!(now - Number(at) <= TTL_MS)) return null;
  return normalizeGmail(email);
}
