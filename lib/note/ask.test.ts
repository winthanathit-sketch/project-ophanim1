import { describe, expect, it } from "vitest";
import { answer, askPrompt, isGeneral, readReply, TOPICS } from "./ask";
import { SCENARIOS } from "./engine";

const ids = (q: string) => answer(q).map((a) => a.id);

describe("answer", () => {
  it("answers in Thai and English, by topic or by attack", () => {
    expect(ids("SIEM คืออะไร")).toEqual(["siem"]);
    expect(ids("what should I do about ransomware?")).toEqual(["ransomware"]);
    expect(ids("แรนซัมแวร์ต้องทำยังไง")).toEqual(["ransomware"]);
    expect(answer("Kerberoasting")[0].text.th).toContain("T1558.003");
    expect(ids("สูตรต้มยำกุ้ง")).toEqual([]);
  });

  it("finds every topic by its own title, in both languages", () => {
    for (const t of TOPICS) {
      expect(ids(t.title.th), t.title.th).toContain(t.id);
      expect(ids(t.title.en), t.title.en).toContain(t.id);
      expect(t.answer.th).toMatch(/[\u0e00-\u0e7f]/);
    }
    const all = [...TOPICS, ...SCENARIOS].map((x) => x.id);
    expect(new Set(all).size).toBe(all.length);
  });
});

it("lets only general questions out with a free key", () => {
  expect(isGeneral("ควรเริ่มทำ Zero Trust อย่างไร")).toBe(true);
  for (const q of [
    "ใครใช้ 10.1.2.3", "is 198.51.100.4 bad", "is bad.example.com safe", "why did user=somchai fail", "a@example.com got mail",
    "password=hunter2 ok?", "x".repeat(301), "1\n2\n3\n4", `hash ${"a".repeat(64)}`, "host=FILE01 is slow",
  ]) {
    expect(isGeneral(q), q).toBe(false);
  }
});

it("reads a reply, and passes on a refusal", () => {
  expect(readReply('```json\n{"onTopic":true,"unsafe":false,"th":" ก ","en":"a"}\n```')).toEqual({ th: "ก", en: "a" });
  expect(readReply('{"onTopic":false}')).toEqual({ refused: "off_topic" });
  expect(readReply('{"onTopic":true,"unsafe":true}')).toEqual({ refused: "unsafe" });
  expect(readReply('{"th":"ก"}')).toBeNull();
  expect(readReply("no")).toBeNull();
  expect(askPrompt("SIEM คืออะไร")).toContain("own notes");
  expect(askPrompt("something else")).not.toContain("own notes");
});
