// The note routes end to end, with a fake store and fake providers.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  data: new Map<string, unknown>(),
  session: { user: { email: "boss@gmail.com" } } as { user: { email?: string } } | null,
  redis: true,
}));
vi.mock("@/auth", () => ({ auth: async () => state.session }));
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
    incr: async (k: string) => {
      const n = Number(state.data.get(k) ?? 0) + 1;
      state.data.set(k, n);
      return n;
    },
    expire: async () => 1,
  };
  return { getRedis: () => (state.redis ? redis : null) };
});

import { POST as write } from "@/app/api/note/route";
import { GET as getSettings, POST as setSettings } from "@/app/api/note/settings/route";
import { POST as learn } from "@/app/api/note/learn/route";
import { DELETE as remove, GET as list, POST as save } from "@/app/api/note/saved/route";

const req = (body: unknown) =>
  new Request("http://x/", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }) as NextRequest;
const LOG = { log: "password=hunter2 fail", counts: "", caseId: "", analyst: "" };
const sent: string[] = [];
let answer = "ก\n=====ENGLISH=====\nE";

beforeEach(() => {
  state.data.clear();
  state.session = { user: { email: "boss@gmail.com" } };
  state.redis = true;
  sent.length = 0;
  answer = "ก\n=====ENGLISH=====\nE";
  vi.stubEnv("ADMIN_EMAIL", "boss@gmail.com");
  vi.stubEnv("AUTH_SECRET", "s");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (init.method === "GET") {
      return JSON.stringify(init.headers).includes("wrong")
        ? new Response("", { status: 401 })
        : Response.json({ data: [{ id: "gpt-9", created: 1 }, { id: "claude-sonnet", created: 1 }] });
    }
    sent.push(init.body as string);
    const event = url.includes("openai")
      ? { type: "response.output_text.delta", delta: answer }
      : { type: "content_block_delta", delta: { text: answer } };
    return new Response(`data: ${JSON.stringify(event)}\n`);
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("never returns a saved key, and stores it sealed", async () => {
  const res = await setSettings(req({ action: "key", id: "gpt", key: "sk-secret" }));
  const text = await res.text();
  expect(JSON.parse(text)).toMatchObject({ lead: "gpt", models: ["gpt-9"] });
  expect(text + JSON.stringify([...state.data])).not.toContain("sk-secret");
  expect(await (await getSettings()).text()).not.toContain("sealed");
});

it("writes with every connected AI, using the team's instructions", async () => {
  await setSettings(req({ action: "key", id: "gpt", key: "k" }));
  await setSettings(req({ action: "key", id: "claude", key: "k" }));
  await setSettings(req({ action: "style", style: "OUR STYLE" }));
  await setSettings(req({ action: "teach", text: "OUR RULE" }));
  const events = (await (await write(req(LOG))).text()).trim().split("\n").map((l) => JSON.parse(l) as { type: string });
  expect(events.at(-1)).toEqual({ type: "done", th: "ก", en: "E" });
  expect(sent).toHaveLength(3);
  for (const body of sent) {
    expect(body).toContain("OUR STYLE");
    expect(body).toContain("OUR RULE");
    expect(body).not.toContain("hunter2");
  }
});

it("manages settings, and refuses bad ones", async () => {
  const post = async (body: unknown) => (await setSettings(req(body))).status;
  expect(await post({ action: "key", id: "gemini", key: "k" })).toBe(409);
  expect(await post({ action: "key", id: "gpt", key: "wrong" })).toBe(502);
  expect(await post({ action: "key", id: "x", key: "k" })).toBe(400);
  expect(await post({ action: "nope" })).toBe(400);
  expect(await post("not json")).toBe(400);
  expect(await post({ action: "models", id: "gpt" })).toBe(400);
  expect(await post({ action: "key", id: "gpt", key: "k" })).toBe(200);
  expect(await post({ action: "models", id: "gpt" })).toBe(200);
  expect(await post({ action: "model", id: "gpt", model: "gpt-9" })).toBe(200);
  expect(await post({ action: "lead", id: "gpt" })).toBe(200);
  expect(await post({ action: "paid", paid: true })).toBe(200);
  expect(await post({ action: "key", id: "gemini", key: "k" })).toBe(409);
  const { lessons } = (await (await setSettings(req({ action: "teach", text: "r" }))).json()) as { lessons: { id: string }[] };
  const after = await setSettings(req({ action: "forget", lesson: lessons[0].id }));
  expect(await after.json()).toMatchObject({ lessons: [], geminiPaid: true });
  expect(await (await setSettings(req({ action: "remove-key", id: "gpt" }))).json()).toMatchObject({ lead: null });
});

it("matches the other language, and proposes rules to the admin only", async () => {
  await setSettings(req({ action: "key", id: "gpt", key: "k" }));
  answer = '{"synced":"NEW EN","lessons":["rule"]}';
  const edit = { aiTh: "ก", aiEn: "a", th: "ข", en: "a" };
  expect(await (await learn(req(edit))).json()).toEqual({ th: "ข", en: "NEW EN", lessons: ["rule"] });
  expect((await learn(req({ ...edit, th: "ก" }))).status).toBe(400);
  expect(await (await learn(req({ ...edit, th: "ก", en: "b" }))).json()).toMatchObject({ th: "NEW EN", en: "b" });
  expect(await (await learn(req({ ...edit, en: "b" }))).json()).toMatchObject({ th: "ข", en: "b" });
  state.session = { user: { email: "staff@gmail.com" } };
  expect(await (await learn(req(edit))).json()).toMatchObject({ lessons: [] });
  answer = "junk";
  expect((await learn(req(edit))).status).toBe(502);
});

it("keeps saved notes to their owner", async () => {
  const note = { caseId: "C", th: "ก", en: "a" };
  const { note: saved } = (await (await save(req(note))).json()) as { note: { id: string } };
  expect((await save(req({ ...note, id: "someone-elses" }))).status).toBe(409);
  expect((await save(req({ th: "ก" }))).status).toBe(400);
  state.session = { user: { email: "staff@gmail.com" } };
  expect(await (await list()).json()).toEqual({ notes: [] });
  await remove(req({ id: saved.id }));
  state.session = { user: { email: "boss@gmail.com" } };
  expect(((await (await list()).json()) as { notes: unknown[] }).notes).toHaveLength(1);
  expect((await remove(req({}))).status).toBe(400);
  await remove(req({ id: saved.id }));
  expect(await (await list()).json()).toEqual({ notes: [] });
});

it("refuses strangers, staff in settings, missing storage and floods", async () => {
  expect((await write(req({}))).status).toBe(400);
  expect((await write(req(LOG))).status).toBe(409);
  for (let i = 0; i < 6; i++) await write(req(LOG));
  expect((await write(req(LOG))).status).toBe(429);
  state.session = { user: { email: "staff@gmail.com" } };
  expect((await getSettings()).status).toBe(403);
  state.session = null;
  for (const call of [write, learn, setSettings, save, remove]) expect((await call(req({}))).status).toBe(401);
  state.session = { user: {} };
  expect((await list()).status).toBe(401);
  state.session = { user: { email: "boss@gmail.com" } };
  state.redis = false;
  expect((await write(req(LOG))).status).toBe(503);
  expect((await getSettings()).status).toBe(503);
  expect((await list()).status).toBe(503);
});
