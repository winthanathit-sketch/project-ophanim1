/**
 * What the Cloudflare Worker does to a request before the app sees it.
 *
 * The app reads the visitor's address from `x-real-ip` and `x-forwarded-for`,
 * which on Cloudflare can hold whatever the visitor sent. Both are replaced by
 * the address Cloudflare itself saw, so a password guesser cannot get a fresh
 * allowance by naming a new address each time.
 */
export function trustedRequest(request: Request): Request {
  const headers = new Headers(request.headers);
  const address = headers.get("cf-connecting-ip");
  for (const name of ["x-real-ip", "x-forwarded-for", "forwarded"]) headers.delete(name);
  if (address) {
    headers.set("x-real-ip", address);
    headers.set("x-forwarded-for", address);
  }
  return new Request(request, { headers });
}

const LOCAL = new Set(["localhost", "127.0.0.1"]);

/** The https address for a plain http request, or null when it is fine. */
export function httpsAddress(url: string): string | null {
  const to = new URL(url);
  if (to.protocol !== "http:" || LOCAL.has(to.hostname)) return null;
  to.protocol = "https:";
  return to.href;
}
