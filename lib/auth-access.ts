/**
 * Who may sign in: verified Gmail accounts only, gated by one admin.
 *
 * The admin (ADMIN_EMAIL) always gets in. Every other Gmail account must be on
 * the approved list, which the admin manages from /admin. A Gmail account that
 * is not yet approved is refused, and its address is put on the pending list so
 * the admin can see who asked and approve them with one click.
 *
 * Both lists live in Redis (the same Upstash instance as the cache). Every path
 * fails closed: no admin configured, no Redis, a Redis error, a non-Gmail
 * account, or an unverified address all mean "no". The admin is the one
 * exception to needing Redis, so a fresh deployment can still be signed into.
 *
 * `store` is the small slice of the Upstash client used here, so the tests can
 * pass an in-memory fake instead of a network client.
 */

export interface AccessStore {
  sismember(key: string, member: string): Promise<number | boolean>;
  sadd(key: string, member: string): Promise<unknown>;
  srem(key: string, member: string): Promise<unknown>;
  smembers(key: string): Promise<string[]>;
}

export const APPROVED_KEY = "auth:approved";
export const PENDING_KEY = "auth:pending";

/** How long a signed-in session goes before its approval is checked again. */
export const RECHECK_MS = 5 * 60 * 1000;

const GMAIL_RE = /^[a-z0-9.+_-]+@gmail\.com$/;

/** Trimmed, lowercased email, or null when it is not a Gmail address. */
export function normalizeGmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  return GMAIL_RE.test(email) ? email : null;
}

/** The profile's Gmail address, only when Google says it is verified. */
export function verifiedGmail(profile: unknown): string | null {
  if (typeof profile !== "object" || profile === null) return null;
  const { email, email_verified } = profile as {
    email?: unknown;
    email_verified?: unknown;
  };
  if (email_verified !== true) return null;
  return normalizeGmail(email);
}

/** The configured admin address, or null (which locks everyone out). */
export function adminEmail(
  raw: string | undefined = process.env.ADMIN_EMAIL,
): string | null {
  return normalizeGmail(raw);
}

export function isAdmin(email: unknown, admin: string | null): boolean {
  const normalized = normalizeGmail(email);
  return admin !== null && normalized === admin;
}

async function isApproved(store: AccessStore, email: string): Promise<boolean> {
  return Boolean(await store.sismember(APPROVED_KEY, email));
}

/**
 * The sign-in decision: the admin, or an approved Gmail account. Anyone else
 * is refused here; a refused Gmail account is offered the request-access page
 * (see auth.ts), and nothing is recorded until they press its button.
 */
export async function canSignIn(
  profile: unknown,
  admin: string | null,
  store: AccessStore | null,
): Promise<boolean> {
  const email = verifiedGmail(profile);
  if (!email || !admin) return false;
  if (email === admin) return true;
  if (!store) return false;
  try {
    return await isApproved(store, email);
  } catch (err) {
    console.error("[auth] access check failed:", err);
    return false;
  }
}

/**
 * The "request access" button: put the address on the pending list and, the
 * first time it lands there, call `notify` (which emails the admin). A failed
 * email never loses the request. Returns whether this press added it.
 */
export async function requestAccess(
  store: AccessStore,
  raw: unknown,
  notify?: (email: string) => Promise<void>,
): Promise<"added" | "already" | "invalid"> {
  const email = normalizeGmail(raw);
  if (!email) return "invalid";
  if (await isApproved(store, email)) return "already";
  const added = await store.sadd(PENDING_KEY, email);
  if (added !== 1) return "already";
  if (notify) {
    await notify(email).catch((err: unknown) =>
      console.error("[auth] access request notification failed:", err),
    );
  }
  return "added";
}

/**
 * Re-check an existing session's token, so revoking an address signs it out
 * within RECHECK_MS rather than when the cookie expires. Returns the token to
 * keep (with a fresh check time) or null to end the session.
 */
export async function recheckToken<T extends { email?: unknown; checkedAt?: unknown }>(
  token: T,
  now: number,
  admin: string | null,
  store: AccessStore | null,
): Promise<T | null> {
  const last = typeof token.checkedAt === "number" ? token.checkedAt : 0;
  if (now - last < RECHECK_MS) return token;

  const email = normalizeGmail(token.email);
  if (!email || !admin) return null;
  if (email !== admin) {
    if (!store) return null;
    try {
      if (!(await isApproved(store, email))) return null;
    } catch (err) {
      console.error("[auth] access recheck failed:", err);
      return null;
    }
  }
  return { ...token, checkedAt: now };
}

/** Approve a Gmail address (and drop it from pending). False if invalid. */
export async function approveEmail(
  store: AccessStore,
  raw: unknown,
): Promise<boolean> {
  const email = normalizeGmail(raw);
  if (!email) return false;
  await store.sadd(APPROVED_KEY, email);
  await store.srem(PENDING_KEY, email);
  return true;
}

/** Remove an address from the approved list. */
export async function revokeEmail(store: AccessStore, raw: unknown): Promise<void> {
  const email = normalizeGmail(raw);
  if (email) await store.srem(APPROVED_KEY, email);
}

/** Drop a pending request without approving it. */
export async function rejectEmail(store: AccessStore, raw: unknown): Promise<void> {
  const email = normalizeGmail(raw);
  if (email) await store.srem(PENDING_KEY, email);
}

export async function listAccess(
  store: AccessStore,
): Promise<{ approved: string[]; pending: string[] }> {
  const [approved, pending] = await Promise.all([
    store.smembers(APPROVED_KEY),
    store.smembers(PENDING_KEY),
  ]);
  return { approved: [...approved].sort(), pending: [...pending].sort() };
}

/** The slice of the Redis client the admin audit log uses. */
export interface AuditStore {
  lpush(key: string, value: string): Promise<unknown>;
  ltrim(key: string, start: number, stop: number): Promise<unknown>;
  lrange(key: string, start: number, stop: number): Promise<unknown[]>;
}

export const AUDIT_KEY = "auth:audit";
const AUDIT_MAX = 200;

export interface AuditEntry {
  at: string;
  by: string;
  action: "approve" | "reject" | "revoke" | "request";
  email: string;
}

/** Record who changed access, to whom and when; keeps the newest 200. */
export async function logAudit(store: AuditStore, entry: AuditEntry): Promise<void> {
  try {
    await store.lpush(AUDIT_KEY, JSON.stringify(entry));
    await store.ltrim(AUDIT_KEY, 0, AUDIT_MAX - 1);
  } catch (err) {
    console.error("[auth] audit log write failed:", err);
  }
}

export async function listAudit(store: AuditStore, limit = 20): Promise<AuditEntry[]> {
  try {
    const rows = await store.lrange(AUDIT_KEY, 0, limit - 1);
    return rows
      .map((r) => (typeof r === "string" ? safeParse(r) : (r as AuditEntry)))
      .filter((r): r is AuditEntry => !!r && typeof r.email === "string");
  } catch (err) {
    console.error("[auth] audit log read failed:", err);
    return [];
  }
}

function safeParse(s: string): AuditEntry | null {
  try {
    return JSON.parse(s) as AuditEntry;
  } catch {
    return null;
  }
}
