// The note routes and their storage, with a fake Redis and session.
import { beforeEach, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  data: new Map<string, unknown>(),
  session: null as { user: { email?: string } } | null,
  redis: true,
  site: "",
}));
vi.mock("@/auth", () => ({ auth: async () => state.session }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(state.site ? { "sec-fetch-site": state.site } : {}) }));
vi.mock("@/lib/ti/cache", () => {
  const hash = (k: string) => (state.data.get(k) ?? {}) as Record<string, unknown>;
  const redis = {
    get: async (k: string) => state.data.get(k) ?? null,
    set: async (k: string, v: unknown) => state.data.set(k, v),
    hgetall: async (k: string) => state.data.get(k) ?? null,
    hset: async (k: string, f: object) => state.data.set(k, { ...hash(k), ...f }),
    hdel: async (k: string, f: string) => {
      const next = { ...hash(k) };
      delete next[f];
      state.data.set(k, next);
    },
    hlen: async (k: string) => Object.keys(hash(k)).length,
    hexists: async (k: string, f: string) => f in hash(k),
    incr: async () => 1,
    expire: async () => 1,
  };
  return { getRedis: () => (state.redis ? redis : null) };
});

import { DELETE as remove, GET as list, POST as save } from "@/app/api/note/saved/route";
import { DELETE as forget, GET as team, POST as teach } from "@/app/api/note/team/route";
import type { TeamKnowledge } from "./engine";
import { addWaiting, readWaiting, SAVED_LIMIT, type NoteStore } from "./store";

const req = (body: unknown) =>
  new Request("http://x/", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }) as NextRequest;
const as = (email?: string) => {
  state.session = { user: { email } };
};

beforeEach(() => {
  state.data.clear();
  state.redis = true;
  state.site = "";
  vi.stubEnv("ADMIN_EMAIL", "boss@gmail.com");
  as("boss@gmail.com");
});

it("lets the admin teach and forget, and everyone read", async () => {
  const rule = { kind: "rule", find: "vault", severity: "High", th: "", en: "" };
  const wording = { kind: "wording", from: "Critical", to: "P1" };
  expect((await teach(req(rule))).status).toBe(200);
  await teach(req({ ...wording, to: "P0" }));
  await teach(req(wording));
  for (const bad of [{ ...rule, find: "" }, { ...rule, severity: "" }, { ...rule, severity: "x" }, { ...wording, from: "ab" }, {}, "no"]) {
    expect((await teach(req(bad))).status).toBe(400);
  }
  as("staff@gmail.com");
  const seen = (await (await team()).json()) as TeamKnowledge;
  expect(seen.rules).toHaveLength(1);
  expect(seen.wording.map((w) => w.to)).toEqual(["P1"]);
  expect((await teach(req(rule))).status).toBe(403);
  expect((await forget(req({ id: "x" }))).status).toBe(403);
  as("boss@gmail.com");
  expect((await forget(req({}))).status).toBe(400);
  await forget(req({ id: seen.rules[0].id }));
  expect(await (await forget(req({ id: seen.wording[0].id }))).json()).toEqual({ rules: [], wording: [], phrases: [] });
});

it("teaches only phrases that training put on the waiting list", async () => {
  const typed = { kind: "phrases", accept: true, phrases: [{ scenario: "ransomware", find: "customer text" }] };
  expect(await (await teach(req(typed))).json()).toEqual({ error: "not_from_training" });
  expect((await teach(req({ kind: "phrases", ids: ["x", 1], accept: true }))).status).toBe(409);
  const { getRedis } = await import("@/lib/ti/cache");
  const store = getRedis() as unknown as NoteStore;
  await addWaiting(store, "ransomware", ["renamed to + .locked", "note in every folder"]);
  await addWaiting(store, "ransomware", ["renamed to + .locked"]);
  const [first, second] = await readWaiting(store);
  expect(await readWaiting(store)).toHaveLength(2);
  const accept = (id: string, yes: boolean) => teach(req({ kind: "phrases", ids: [id], accept: yes }));
  expect((await (await accept(second.id, false)).json()).phrases).toEqual([]);
  const { phrases: kept } = (await (await accept(first.id, true)).json()) as TeamKnowledge;
  expect(kept?.map((p) => p.find)).toEqual(["renamed to + .locked"]);
  expect(await readWaiting(store)).toEqual([]);
  await addWaiting(store, "ransomware", ["renamed to + .locked"]);
  const [again] = await readWaiting(store);
  expect((await (await accept(again.id, true)).json()).phrases).toHaveLength(1);
  expect(await (await forget(req({ id: kept![0].id }))).json()).toMatchObject({ phrases: [] });
});

it("keeps saved notes to their owner", async () => {
  const note = { caseId: "C", th: "ก", en: "a" };
  const { note: first } = (await (await save(req(note))).json()) as { note: { id: string } };
  expect((await save(req({ ...note, id: first.id, en: "b" }))).status).toBe(200);
  expect((await save(req({ ...note, id: "not-mine" }))).status).toBe(409);
  expect((await save(req({ th: "ก" }))).status).toBe(400);
  await save(req(note));
  as("staff@gmail.com");
  expect(await (await list()).json()).toEqual({ notes: [] });
  await remove(req({ id: first.id }));
  as("boss@gmail.com");
  expect(((await (await list()).json()) as { notes: unknown[] }).notes).toHaveLength(2);
  expect((await remove(req({}))).status).toBe(400);
  await remove(req({ id: first.id }));
  for (let i = 1; i < SAVED_LIMIT; i++) await save(req(note));
  expect((await save(req(note))).status).toBe(409);
});

it("refuses a request sent by another site", async () => {
  state.site = "cross-site";
  for (const call of [teach, forget, save, remove]) expect((await call(req({}))).status).toBe(403);
  for (const call of [team, list]) expect((await call()).status).toBe(403);
});

it("refuses strangers, and says when storage is missing", async () => {
  state.redis = false;
  for (const call of [teach, forget, save, remove]) expect((await call(req({}))).status).toBe(503);
  for (const call of [team, list]) expect((await call()).status).toBe(503);
  state.session = null;
  for (const call of [teach, forget, save, remove]) expect((await call(req({}))).status).toBe(401);
  for (const call of [team, list]) expect((await call()).status).toBe(401);
  as(undefined);
  expect((await list()).status).toBe(401);
});
