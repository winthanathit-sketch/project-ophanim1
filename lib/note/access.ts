/**
 * Who is calling a note route: the shared session check first, then the
 * person's address and whether they are the admin. `next dev` skips sign-in
 * everywhere else in the app, so here it counts as the admin.
 */
import { adminEmail, isAdmin } from "@/lib/auth-access";
import { authSecret } from "@/lib/auth-secret";
import { requireSession } from "@/lib/require-session";
import { getRedis } from "@/lib/ti/cache";

export interface Caller {
  email: string;
  admin: boolean;
}

export async function noteCaller(): Promise<Caller | Response> {
  const refused = await requireSession();
  if (refused) return refused;
  if (process.env.NODE_ENV === "development") return { email: "dev@localhost", admin: true };
  // The session cookie is SameSite=Lax. This refuses another site's request
  // even if that ever changes. Browsers set the header and pages cannot.
  const { headers } = await import("next/headers");
  if ((await headers()).get("sec-fetch-site") === "cross-site") return refuse("cross_site", 403);
  const { auth } = await import("@/auth");
  const email = (await auth())?.user?.email;
  if (!email) return Response.json({ error: "unauthorized" }, { status: 401 });
  return { email, admin: isAdmin(email, adminEmail()) };
}

export function refuse(error: string, status: number): Response {
  return Response.json({ error }, { status });
}

/** The JSON body as an object, or null. */
export async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** A trimmed string no longer than `max`, or null when it is not one. */
export function textField(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length <= max ? text : null;
}

/** The caller, storage and secret a Gemini route needs, or the refusal. */
export async function openNote(adminOnly: boolean) {
  const caller: Caller | Response = await noteCaller();
  if (caller instanceof Response) return caller;
  if (adminOnly && !caller.admin) return refuse("admin_only", 403);
  const store = getRedis();
  const secret = authSecret();
  return store && secret ? { caller, store, secret } : refuse("no_store", 503);
}
