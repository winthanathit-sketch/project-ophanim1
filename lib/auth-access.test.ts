import { describe, expect, it, vi } from "vitest";
import {
  APPROVED_KEY,
  PENDING_KEY,
  RECHECK_MS,
  adminEmail,
  approveEmail,
  canSignIn,
  isAdmin,
  listAccess,
  listAudit,
  logAudit,
  normalizeGmail,
  recheckToken,
  rejectEmail,
  requestAccess,
  revokeEmail,
  verifiedGmail,
  type AccessStore,
} from "@/lib/auth-access";

function fakeStore(): AccessStore & { sets: Map<string, Set<string>> } {
  const sets = new Map<string, Set<string>>();
  const get = (k: string) => {
    if (!sets.has(k)) sets.set(k, new Set());
    return sets.get(k)!;
  };
  return {
    sets,
    sismember: async (k, m) => (get(k).has(m) ? 1 : 0),
    sadd: async (k, m) => {
      const set = get(k);
      const had = set.has(m);
      set.add(m);
      return had ? 0 : 1;
    },
    srem: async (k, m) => get(k).delete(m),
    smembers: async (k) => [...get(k)],
  };
}

function brokenStore(): AccessStore {
  const fail = async () => {
    throw new Error("redis down");
  };
  return { sismember: fail, sadd: fail, srem: fail, smembers: fail };
}

const ADMIN = "boss@gmail.com";
const gmail = (email: string, verified = true) => ({
  email,
  email_verified: verified,
});

describe("normalizeGmail / verifiedGmail / adminEmail / isAdmin", () => {
  it("accepts and normalizes Gmail addresses only", () => {
    expect(normalizeGmail("  A.B@Gmail.com ")).toBe("a.b@gmail.com");
    expect(normalizeGmail("someone@truedigital.com")).toBeNull();
    expect(normalizeGmail("x@gmail.com.evil.com")).toBeNull();
    expect(normalizeGmail(42)).toBeNull();
  });

  it("requires a verified email on the profile", () => {
    expect(verifiedGmail(gmail("a@gmail.com"))).toBe("a@gmail.com");
    expect(verifiedGmail(gmail("a@gmail.com", false))).toBeNull();
    expect(verifiedGmail({ email: "a@gmail.com" })).toBeNull();
    expect(verifiedGmail(null)).toBeNull();
    expect(verifiedGmail("a@gmail.com")).toBeNull();
  });

  it("reads the admin from the environment by default", () => {
    vi.stubEnv("ADMIN_EMAIL", " Boss@gmail.com ");
    expect(adminEmail()).toBe(ADMIN);
    vi.unstubAllEnvs();
    expect(adminEmail(undefined)).toBeNull();
    expect(adminEmail("boss@company.com")).toBeNull();
  });

  it("matches the admin exactly", () => {
    expect(isAdmin("BOSS@gmail.com", ADMIN)).toBe(true);
    expect(isAdmin("other@gmail.com", ADMIN)).toBe(false);
    expect(isAdmin(ADMIN, null)).toBe(false);
    expect(isAdmin(undefined, ADMIN)).toBe(false);
  });
});

describe("canSignIn", () => {
  it("always admits the admin, even without Redis", async () => {
    expect(await canSignIn(gmail(ADMIN), ADMIN, null)).toBe(true);
  });

  it("refuses everyone when no admin is configured", async () => {
    expect(await canSignIn(gmail(ADMIN), null, fakeStore())).toBe(false);
  });

  it("refuses non-Gmail and unverified accounts without recording them", async () => {
    const store = fakeStore();
    expect(await canSignIn(gmail("a@truedigital.com"), ADMIN, store)).toBe(false);
    expect(await canSignIn(gmail("a@gmail.com", false), ADMIN, store)).toBe(false);
    expect(store.sets.get(PENDING_KEY)).toBeUndefined();
  });

  it("admits an approved Gmail account", async () => {
    const store = fakeStore();
    await approveEmail(store, "a@gmail.com");
    expect(await canSignIn(gmail("a@gmail.com"), ADMIN, store)).toBe(true);
  });

  it("refuses an unapproved Gmail account without recording anything", async () => {
    const store = fakeStore();
    expect(await canSignIn(gmail("a@gmail.com"), ADMIN, store)).toBe(false);
    expect(store.sets.get(PENDING_KEY)).toBeUndefined();
  });

  it("refuses non-admins when Redis is missing or failing", async () => {
    expect(await canSignIn(gmail("a@gmail.com"), ADMIN, null)).toBe(false);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await canSignIn(gmail("a@gmail.com"), ADMIN, brokenStore())).toBe(false);
  });
});

describe("recheckToken", () => {
  const now = 10 * RECHECK_MS;

  it("keeps a recently checked token untouched", async () => {
    const token = { email: "a@gmail.com", checkedAt: now - 1 };
    expect(await recheckToken(token, now, ADMIN, null)).toBe(token);
  });

  it("refreshes the admin without Redis", async () => {
    expect(await recheckToken({ email: ADMIN }, now, ADMIN, null)).toEqual({
      email: ADMIN,
      checkedAt: now,
    });
  });

  it("refreshes a still-approved account", async () => {
    const store = fakeStore();
    await approveEmail(store, "a@gmail.com");
    const token = { email: "a@gmail.com", checkedAt: "stale" };
    expect(await recheckToken(token, now, ADMIN, store)).toEqual({
      email: "a@gmail.com",
      checkedAt: now,
    });
  });

  it("ends the session once an account is revoked", async () => {
    const store = fakeStore();
    await approveEmail(store, "a@gmail.com");
    await revokeEmail(store, "a@gmail.com");
    expect(await recheckToken({ email: "a@gmail.com" }, now, ADMIN, store)).toBeNull();
  });

  it("ends the session on any uncertainty", async () => {
    expect(await recheckToken({ email: "a@gmail.com" }, now, null, fakeStore())).toBeNull();
    expect(await recheckToken({}, now, ADMIN, fakeStore())).toBeNull();
    expect(await recheckToken({ email: "a@gmail.com" }, now, ADMIN, null)).toBeNull();
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      await recheckToken({ email: "a@gmail.com" }, now, ADMIN, brokenStore()),
    ).toBeNull();
  });
});

describe("requestAccess", () => {
  it("files a request once, notifying only the first time", async () => {
    const store = fakeStore();
    const notify = vi.fn().mockResolvedValue(undefined);
    expect(await requestAccess(store, "A@gmail.com", notify)).toBe("added");
    expect(await requestAccess(store, "a@gmail.com", notify)).toBe("already");
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith("a@gmail.com");
    expect([...store.sets.get(PENDING_KEY)!]).toEqual(["a@gmail.com"]);
  });

  it("keeps the request when the email fails, and works without a notifier", async () => {
    const store = fakeStore();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = vi.fn().mockRejectedValue(new Error("smtp down"));
    expect(await requestAccess(store, "b@gmail.com", failing)).toBe("added");
    expect(await requestAccess(store, "c@gmail.com")).toBe("added");
    expect([...store.sets.get(PENDING_KEY)!].sort()).toEqual(["b@gmail.com", "c@gmail.com"]);
  });

  it("skips invalid and already-approved addresses", async () => {
    const store = fakeStore();
    expect(await requestAccess(store, "a@work.com")).toBe("invalid");
    await approveEmail(store, "a@gmail.com");
    expect(await requestAccess(store, "a@gmail.com")).toBe("already");
  });
});

describe("admin list management", () => {
  it("approves, rejects, revokes and lists", async () => {
    const store = fakeStore();
    await requestAccess(store, "b@gmail.com");
    await requestAccess(store, "a@gmail.com");
    await requestAccess(store, "c@gmail.com");

    expect(await approveEmail(store, "B@gmail.com")).toBe(true);
    await rejectEmail(store, "c@gmail.com");
    expect(await listAccess(store)).toEqual({
      approved: ["b@gmail.com"],
      pending: ["a@gmail.com"],
    });

    await revokeEmail(store, "b@gmail.com");
    expect(store.sets.get(APPROVED_KEY)!.size).toBe(0);
  });

  it("ignores invalid addresses", async () => {
    const store = fakeStore();
    expect(await approveEmail(store, "a@truedigital.com")).toBe(false);
    await revokeEmail(store, "nope");
    await rejectEmail(store, "nope");
    expect(store.sets.size).toBe(0);
  });
});

describe("audit log", () => {
  function auditStore() {
    let list: unknown[] = [];
    return {
      get list() {
        return list;
      },
      lpush: async (_k: string, v: string) => {
        list.unshift(v);
      },
      ltrim: async (_k: string, a: number, b: number) => {
        list = list.slice(a, b + 1);
      },
      lrange: async (_k: string, a: number, b: number) => list.slice(a, b + 1),
    };
  }
  const entry = (email: string) =>
    ({ at: "2026-12-21T00:00:00Z", by: ADMIN, action: "approve", email }) as const;

  it("writes newest first, trims to 200, and reads back", async () => {
    const s = auditStore();
    for (let i = 0; i < 205; i++) await logAudit(s, entry(`u${i}@gmail.com`));
    expect(s.list).toHaveLength(200);
    const rows = await listAudit(s, 2);
    expect(rows.map((r) => r.email)).toEqual(["u204@gmail.com", "u203@gmail.com"]);
    expect(await listAudit(s)).toHaveLength(20);
  });

  it("skips garbage rows and accepts already-parsed ones", async () => {
    const s = auditStore();
    s.list.push("not json", { ...entry("p@gmail.com") }, { nope: 1 });
    expect((await listAudit(s)).map((r) => r.email)).toEqual(["p@gmail.com"]);
  });

  it("never throws when Redis fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fail = async () => {
      throw new Error("down");
    };
    const broken = { lpush: fail, ltrim: fail, lrange: fail };
    await expect(logAudit(broken, entry("a@gmail.com"))).resolves.toBeUndefined();
    expect(await listAudit(broken)).toEqual([]);
  });
});
