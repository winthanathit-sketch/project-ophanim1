import { afterEach, expect, it, vi } from "vitest";
import { ask, AiError } from "./providers";
import type { Writer } from "./store";
import { writeNote, type NoteEvent } from "./write";

vi.mock("./providers", async (load) => ({ ...(await load<typeof import("./providers")>()), ask: vi.fn() }));
const mocked = vi.mocked(ask);
afterEach(() => mocked.mockReset());

const ai = (id: Writer["id"]): Writer => ({ id, key: "k", model: "m" });
const input = { log: "L", counts: "", caseId: "", analyst: "", now: "" };
const NOTE = "ก\n=====ENGLISH=====\nE";

async function run(ais: Writer[], signal = new AbortController().signal) {
  const events: NoteEvent[] = [];
  await writeNote(ais, input, { style: "", lessons: [] }, signal, (e) => events.push(e));
  return events;
}

it("writes directly with one AI", async () => {
  mocked.mockImplementation(async (_, o) => (o.onText?.(NOTE), NOTE));
  expect((await run([ai("gpt")])).map((e) => e.type)).toEqual(["writing", "text", "done"]);
});

it("gives the lead every draft, and survives an AI that fails", async () => {
  mocked.mockImplementation(async (id, o) => {
    if (id === "gemini") throw new AiError("bad_key");
    return o.onText ? NOTE : `draft by ${id}`;
  });
  const events = await run([ai("claude"), ai("gemini"), ai("gpt")]);
  expect(events).toContainEqual({ type: "draft", id: "gemini", error: "bad_key" });
  expect(events.at(-1)).toEqual({ type: "done", th: "ก", en: "E" });
  const prompt = mocked.mock.lastCall![1].prompt;
  expect(prompt).toContain("draft by claude");
  expect(prompt).toContain("draft by gpt");
});

it("hands over when the lead fails, then gives up", async () => {
  mocked.mockImplementation(async (id, o) => {
    if (!o.onText) return "d";
    if (id === "claude") throw new Error("x");
    return NOTE;
  });
  expect((await run([ai("claude"), ai("gpt")])).at(-1)?.type).toBe("done");
  mocked.mockResolvedValue("no english");
  expect((await run([ai("claude"), ai("gpt")])).at(-1)).toEqual({ type: "error", code: "failed" });
});

it("stops when the reader has gone", async () => {
  mocked.mockRejectedValue(new AiError("timeout"));
  expect((await run([ai("gpt")], AbortSignal.abort())).map((e) => e.type)).toEqual([]);
});
