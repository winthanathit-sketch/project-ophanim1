// The Gemini route and client, with a fake Redis, session and Google.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  data: new Map<string, unknown>(),
  email: "boss@gmail.com",
  redis: true,
  site: "",
}));
vi.mock("@/auth", () => ({ auth: async () => ({ user: { email: state.email } }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(state.site ? { "sec-fetch-site": state.site } : {}) }));
vi.mock("@/lib/ti/cache", () => ({
  getRedis: () =>
    state.redis
      ? {
          get: async (k: string) => state.data.get(k) || null,
          set: async (k: string, v: unknown) => state.data.set(k, v),
          incr: async (k: string) => {
            const n = Number(state.data.get(k) ?? 0) + 1;
            state.data.set(k, n);
            return n;
          },
          expire: async () => 1,
          hgetall: async (k: string) => state.data.get(k) ?? null,
          hset: async (k: string, f: object) => state.data.set(k, { ...(state.data.get(k) as object), ...f }),
        }
      : null,
}));

import { DELETE, GET, POST, PUT } from "@/app/api/note/gemini/route";
import { POST as ask } from "@/app/api/note/ask/route";
import { GET as progress, POST as train } from "@/app/api/note/train/route";
import { ORDERS } from "./orders";
import { seal, unseal } from "./gemini";

const req = (body: unknown) => new Request("http://x/", { method: "POST", body: JSON.stringify(body) }) as NextRequest;
const MODELS = {
  models: [
    { name: "models/gemini-9-pro", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-flash-latest", supportedGenerationMethods: ["generateContent"] },
    { name: "models/gemini-9-image", supportedGenerationMethods: ["generateContent"] },
    { name: "models/embedding" },
  ],
};
const GOOD = '{"summary":{"th":"ก","en":"a"}}';
const say = (text: string, finishReason = "STOP") => Response.json({ candidates: [{ finishReason, content: { parts: [{ text: "x", thought: true }, { text }] } }] });
const NOTE = { log: "password=hunter2 fail", th: "ก", en: "a" };
const sent: string[] = [];
let reply: () => Response | Promise<Response>;

beforeEach(() => {
  state.data.clear();
  state.email = "boss@gmail.com";
  state.redis = true;
  state.site = "";
  sent.length = 0;
  reply = () => say(GOOD);
  vi.stubEnv("ADMIN_EMAIL", "boss@gmail.com");
  vi.stubEnv("AUTH_SECRET", "s");
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    if (init.method === "GET") {
      const bad = JSON.stringify(init.headers).includes("wrong");
      return bad ? new Response("API key not valid: wrong", { status: 400 }) : Response.json(MODELS);
    }
    sent.push(init.body as string);
    return reply();
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("saves a paid key sealed, and never gives it back", async () => {
  const bad = await PUT(req({ key: "wrong", paid: true }));
  expect(await bad.json()).toEqual({ error: "bad_key" });
  const saved = await (await PUT(req({ key: "AIsecret", paid: true }))).text();
  expect(JSON.parse(saved)).toEqual({ model: "gemini-flash-latest", models: ["gemini-flash-latest", "gemini-9-pro"], paid: true });
  expect(saved + (await (await GET()).text()) + JSON.stringify([...state.data])).not.toContain("AIsecret");
  expect(await (await PUT(req({ model: "gemini-9-pro" }))).json()).toMatchObject({ model: "gemini-9-pro", paid: true });
  expect(await (await DELETE()).json()).toEqual({ model: null });
  expect(await (await GET()).json()).toEqual({ model: null, paid: false });
  expect((await PUT(req({}))).status).toBe(400);
  expect((await PUT(req({ key: "a b", paid: true }))).status).toBe(400);
});

it("opens a sealed key only with the same secret", () => {
  expect(unseal(seal("k", "a"), "a")).toBe("k");
  expect(unseal(seal("k", "a"), "b")).toBeNull();
});

it("lets anyone signed in ask, but only the admin manage the key", async () => {
  expect((await POST(req(NOTE))).status).toBe(409);
  await PUT(req({ key: "k", paid: true }));
  state.email = "staff@gmail.com";
  expect((await PUT(req({ key: "k", paid: true }))).status).toBe(403);
  expect((await DELETE()).status).toBe(403);
  expect(await (await POST(req(NOTE))).json()).toMatchObject({ summary: { en: "a" }, dropped: 0 });
  expect(sent[0]).not.toContain("hunter2");
  expect((await POST(req({}))).status).toBe(400);
  for (let i = 0; i < 6; i++) await POST(req(NOTE));
  expect((await POST(req(NOTE))).status).toBe(429);
});

it("never sends a note with a free key, but lets it train", async () => {
  await PUT(req({ key: "k" }));
  expect(await (await POST(req(NOTE))).json()).toEqual({ error: "gemini_unpaid" });
  // A key saved before free keys were told apart counts as free.
  const config = state.data.get("note:gemini") as { paid?: boolean };
  delete config.paid;
  expect((await POST(req(NOTE))).status).toBe(409);
  expect(sent).toEqual([]);

  reply = () => say(JSON.stringify({ attacks: ["saw an odd thing"], normals: ["b", "c", "d"], phrases: ["Odd Thing", "from 198.51.100.4"] }));
  const lesson = await train(req({ scenario: "ransomware", log: "SECRET LOG" }));
  const { waiting, ...result } = (await lesson.json()) as { waiting: { find: string }[] };
  expect(result).toEqual({ kept: 1, rejected: 0, done: {} });
  expect(waiting.map((p) => p.find)).toEqual(["odd thing"]);
  // An order in git says what to teach. Text sent along is ignored.
  const ordered = await train(req({ order: ORDERS[0].id, teach: "SECRET LOG" }));
  expect(await ordered.json()).toMatchObject({ done: { [ORDERS[0].id]: 1 } });
  expect(sent[1]).toContain(JSON.stringify(ORDERS[0].teach).slice(1, -1));
  expect(sent[1]).not.toContain("SECRET LOG");
  expect(await (await progress()).json()).toMatchObject({ done: { [ORDERS[0].id]: 1 } });
  expect(sent[0]).not.toContain("SECRET LOG");
  expect((await train(req({ scenario: "nope" }))).status).toBe(400);
  reply = () => say("sorry");
  expect((await train(req({ scenario: "ransomware" }))).status).toBe(502);
  reply = () => new Response("", { status: 429 });
  expect(await (await train(req({ scenario: "ransomware" }))).json()).toEqual({ error: "rate_limited" });
  for (let i = 0; i < 7; i++) await train(req({ scenario: "ransomware" }));
  expect((await train(req({ scenario: "ransomware" }))).status).toBe(429);
  await DELETE();
  expect((await train(req({ scenario: "ransomware" }))).status).toBe(409);
  state.email = "staff@gmail.com";
  expect((await progress()).status).toBe(403);
  expect((await train(req({ scenario: "ransomware" }))).status).toBe(403);
});

it("answers security questions, but never with a free key", async () => {
  expect((await ask(req({ question: "What is SIEM" }))).status).toBe(409);
  await PUT(req({ key: "k" }));
  expect((await ask(req({}))).status).toBe(400);
  expect(await (await ask(req({ question: "What is SIEM" }))).json()).toEqual({ error: "gemini_unpaid" });
  expect(sent).toEqual([]);
  await PUT(req({ paid: true }));
  reply = () => say('{"onTopic":true,"th":"ก","en":"a"}');
  expect(await (await ask(req({ question: "What is SIEM" }))).json()).toEqual({ th: "ก", en: "a" });
  reply = () => say('{"onTopic":false}');
  expect((await ask(req({ question: "best pizza" }))).status).toBe(422);
  reply = () => say("?");
  expect((await ask(req({ question: "What is SIEM" }))).status).toBe(502);
  reply = () => new Response("", { status: 500 });
  expect((await ask(req({ question: "What is SIEM" }))).status).toBe(502);
  reply = () => say('{"onTopic":true,"th":"ก","en":"a"}');
  expect((await ask(req({ question: "is MASKED_INTERNAL_IP_1 safe" }))).status).toBe(200);
  await ask(req({ question: "What is SIEM" }));
  expect((await ask(req({ question: "What is SIEM" }))).status).toBe(429);
});

it("reports each way Gemini can fail", async () => {
  await PUT(req({ key: "k", paid: true }));
  const cases: [() => Response | Promise<Response>, string][] = [
    [() => new Response("", { status: 429 }), "rate_limited"],
    [() => new Response("", { status: 500 }), "failed"],
    [() => say("cut", "MAX_TOKENS"), "too_long"],
    [() => Response.json({}), "failed"],
    [() => say("sorry"), "bad_answer"],
  ];
  for (const [answer, error] of cases) {
    reply = answer;
    expect(await (await POST(req(NOTE))).json()).toEqual({ error });
  }
  state.data.delete([...state.data.keys()].find((k) => k.includes(":gemini:"))!);
  reply = () => Promise.reject(new DOMException("late", "TimeoutError"));
  expect(await (await POST(req(NOTE))).json()).toEqual({ error: "timeout" });
  reply = () => Promise.reject(new Error("down"));
  expect(await (await POST(req(NOTE))).json()).toEqual({ error: "unreachable" });
  state.redis = false;
  expect((await GET()).status).toBe(503);
});
