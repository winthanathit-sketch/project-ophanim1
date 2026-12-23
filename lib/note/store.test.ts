import { describe, expect, it } from "vitest";
import {
  addLesson, deleteNote, LESSON_MAX, listSaved, readConfig, SAVED_LIMIT, saveNote, seal, unseal,
  writeConfig, writers, type NoteStore,
} from "./store";

function fakeStore(): NoteStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  const hash = (key: string) => (data.get(key) ?? {}) as Record<string, unknown>;
  return {
    data,
    get: async (key) => data.get(key) ?? null,
    set: async (key, value) => data.set(key, value),
    hgetall: async (key) => (data.get(key) as Record<string, unknown>) ?? null,
    hset: async (key, fields) => data.set(key, { ...hash(key), ...fields }),
    hdel: async (key, field) => {
      const next = { ...hash(key) };
      delete next[field];
      data.set(key, next);
    },
    hlen: async (key) => Object.keys(hash(key)).length,
    hexists: async (key, field) => (field in hash(key) ? 1 : 0),
  };
}

describe("API keys", () => {
  it("are sealed, and open only with the same secret", () => {
    const sealed = seal("sk-123", "secret");
    expect(sealed).not.toContain("sk-123");
    expect(unseal(sealed, "secret")).toBe("sk-123");
    expect(unseal(sealed, "other")).toBeNull();
    expect(unseal("junk", "secret")).toBeNull();
  });

  it("are used lead first, and Gemini only when billing is confirmed", async () => {
    const store = fakeStore();
    const config = await readConfig(store);
    const key = (k: string) => ({ sealed: seal(k, "s"), model: "m" });
    config.keys = { gemini: key("a"), gpt: key("b"), claude: key("c") };
    config.lead = "claude";
    await writeConfig(store, config);
    const read = await readConfig(store);
    expect(writers(read, "s").map((w) => w.id)).toEqual(["claude", "gpt"]);
    expect(writers({ ...read, geminiPaid: true }, "s")).toHaveLength(3);
    expect(writers(read, "rotated")).toEqual([]);
  });
});

it("adds a rule once, trimmed to length", async () => {
  const config = await readConfig(fakeStore());
  const one = addLesson(config, ` ${"x".repeat(LESSON_MAX + 5)}`);
  expect(one.lessons[0].text).toHaveLength(LESSON_MAX);
  expect(addLesson(one, one.lessons[0].text)).toBe(one);
  expect(addLesson(one, "  ")).toBe(one);
});

it("keeps each person's notes apart, newest first", async () => {
  const store = fakeStore();
  const note = { caseId: "", th: "ก", en: "a" };
  const first = await saveNote(store, "A@x", note, 1);
  await saveNote(store, "a@x", note, 2);
  await saveNote(store, "a@x", { ...note, id: first!.id, en: "b" }, 3);
  expect((await listSaved(store, "a@x")).map((n) => n.en)).toEqual(["b", "a"]);
  expect(await listSaved(store, "b@x")).toEqual([]);
  await deleteNote(store, "a@x", first!.id);
  expect(await saveNote(store, "a@x", { ...note, id: first!.id })).toBeNull();
  for (let i = 1; i < SAVED_LIMIT; i++) await saveNote(store, "a@x", note);
  expect(await saveNote(store, "a@x", note)).toBeNull();
});
