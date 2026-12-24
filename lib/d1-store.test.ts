// The D1 store, run against a real SQLite with the real migration.
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createD1Store, d1Store, sweepD1, bindD1, type D1Database, type D1Result, type D1Statement } from "./d1-store";
import { getRedis } from "./ti/cache";

let sqlite: DatabaseSync;
let db: D1Database;
let time = 1_000_000;

function open(): D1Database {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync("migrations/0001_store.sql", "utf8"));
  const statement = (sql: string, values: unknown[] = []): D1Statement => ({
    bind: (...next) => statement(sql, next),
    async all(): Promise<D1Result> {
      const s = sqlite.prepare(sql);
      const params = Object.fromEntries(values.map((v, i) => [`?${i + 1}`, v])) as Record<string, string>;
      if (/^\s*SELECT|RETURNING/i.test(sql)) return { results: s.all(params) as Record<string, unknown>[], meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(s.run(params).changes) } };
    },
  });
  return { prepare: (sql) => statement(sql), batch: async (list) => Promise.all(list.map((s) => s.all())) };
}
const store = (secret: string | undefined = "a secret") => createD1Store(db, secret, () => time);
const stored = (table: string) => JSON.stringify(sqlite.prepare(`SELECT * FROM ${table}`).all());

beforeEach(() => {
  db = open();
  time = 1_000_000;
});
afterEach(() => {
  bindD1(undefined);
  vi.unstubAllEnvs();
});

it("keeps values, and lets them expire", async () => {
  const s = store();
  expect(await s.get("a")).toBeNull();
  expect(await s.set("a", { n: 1 }, { ex: 10 })).toBe("OK");
  expect(await s.get("a")).toEqual({ n: 1 });
  await s.set("text", "plain words");
  expect(await s.get("text")).toBe("plain words");
  time += 10_000;
  expect(await s.get("a")).toBeNull();
  await sweepD1(db, time);
  expect(stored("kv")).not.toContain('"a"');
  expect(stored("kv")).toContain("plain words");
});

it("claims a name once until it expires", async () => {
  const s = store();
  expect(await s.set("claim", 1, { nx: true, ex: 5 })).toBe("OK");
  expect(await s.set("claim", 1, { nx: true, ex: 5 })).toBeNull();
  time += 5_000;
  expect(await s.set("claim", 1, { nx: true, ex: 5 })).toBe("OK");
});

it("counts, and starts again after the window", async () => {
  const s = store();
  expect([await s.incr("rl"), await s.incr("rl")]).toEqual([1, 2]);
  expect(await s.expire("rl", 60)).toBe(1);
  expect(await s.incr("rl")).toBe(3);
  time += 60_000;
  expect(await s.incr("rl")).toBe(1);
});

it("keeps lists newest first and trims the oldest", async () => {
  const s = store();
  for (const n of [1, 2, 3, 4]) await s.lpush("list", { n });
  await s.lpush("other", { n: 9 });
  await s.ltrim("list", 0, 2);
  expect(await s.lrange("list", 0, 9)).toEqual([{ n: 4 }, { n: 3 }, { n: 2 }]);
  expect(await s.lrange("list", 1, 1)).toEqual([{ n: 3 }]);
  expect(await s.lindex("list", 0)).toEqual({ n: 4 });
  expect(await s.lindex("none", 0)).toBeNull();
  expect(await s.lrange("other", 0, 9)).toHaveLength(1);
});

it("keeps hashes and sets", async () => {
  const s = store();
  expect(await s.hgetall("h")).toBeNull();
  expect(await s.hset("h", { a: { x: 1 }, b: 2 })).toBe(2);
  expect(await s.hset("h", {})).toBe(0);
  expect(await s.hgetall("h")).toEqual({ a: { x: 1 }, b: 2 });
  expect([await s.hlen("h"), await s.hexists("h", "a"), await s.hexists("h", "z")]).toEqual([2, 1, 0]);
  expect(await s.hdel("h", "a")).toBe(1);
  expect([await s.sadd("set", "x@gmail.com"), await s.sadd("set", "x@gmail.com")]).toEqual([1, 0]);
  expect(await s.smembers("set")).toEqual(["x@gmail.com"]);
  expect([await s.sismember("set", "x@gmail.com"), await s.sismember("set", "y@gmail.com")]).toEqual([1, 0]);
  expect(await s.srem("set", "x@gmail.com")).toBe(1);
});

it("runs a pipeline in one batch, answers in order", async () => {
  const s = store();
  const line = s.pipeline().set("k", 1, { nx: true }).lpush("l", { a: 1 }).ltrim("l", 0, 5).lrange("l", 0, 5);
  expect(await line.exec()).toEqual(["OK", 1, "OK", [{ a: 1 }]]);
  expect(await s.pipeline().exec()).toEqual([]);
});

it("seals private data, and only with the right secret opens it", async () => {
  const s = store();
  await s.set("note:team", { rules: ["server ของลูกค้า"] });
  await s.hset("note:saved:a@gmail.com", { id: { th: "ความลับ" } });
  expect(stored("kv") + stored("fields")).not.toMatch(/ลูกค้า|ความลับ/);
  expect(await s.get("note:team")).toEqual({ rules: ["server ของลูกค้า"] });
  expect(await store("another").get("note:team")).toBeNull();
  const none = createD1Store(db, undefined);
  expect(await none.get("note:team")).toBeNull();
  expect(() => none.set("note:team", "x")).toThrow("No secret");
});

it("treats hostile keys and values as data", async () => {
  const s = store();
  const bad = "x'; DROP TABLE kv; --";
  await s.set(bad, bad);
  expect(await s.get(bad)).toBe(bad);
  expect(await s.get("' OR 1=1 --")).toBeNull();
});

it("stands in for Redis only when a database is bound", async () => {
  vi.stubEnv("AUTH_SECRET", "s");
  expect(d1Store()).toBeNull();
  bindD1(db);
  await getRedis()!.set("ti:x", { ok: true });
  expect(await getRedis()!.get("ti:x")).toEqual({ ok: true });
});
