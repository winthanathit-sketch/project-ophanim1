import { describe, expect, it } from "vitest";
import blind from "@/note-ai/blind.json";
import { assess, SCENARIOS } from "./engine";
import { cleanPhrase, judge, readLesson, scenarioById, trainingPrompt } from "./trainer";

const lesson = {
  attacks: ["FILE03 4,812 documents renamed to .locked", "FILE04 restore note dropped in every folder"],
  normals: ["Photos renamed by user", "Quarterly report on ransomware", "Printer restarted"],
  phrases: ["renamed to + .locked", "renamed", "never seen anywhere", "restore note dropped"],
};

describe("judge", () => {
  it("keeps phrases that help and drops ones that are broad or useless", () => {
    const result = judge("ransomware", lesson, []);
    expect(result).toEqual({ learned: ["renamed to + .locked", "restore note dropped"], rejected: 2 });
    const learned = result.learned.map((find) => ({ id: find, scenario: "ransomware", find }));
    expect(assess(lesson.attacks[0], [], learned).findings[0].scenario.id).toBe("ransomware");
    expect(judge("ransomware", lesson, learned).learned).toEqual([]);
  });

  it("drops a phrase that changes an answer in the training exam", () => {
    const broad = { attacks: ["login failed oddly"], normals: ["a", "b", "c"], phrases: ["login failed"] };
    expect(judge("c2", broad, []).learned).toEqual([]);
  });
});

it("cleans phrases, refusing ones tied to a case", () => {
  expect(cleanPhrase("  Mass   Rename ")).toBe("mass rename");
  for (const bad of [3, "abc", "x".repeat(61), "a, bcd", "ab + cdef", "a.b@c", "from 10.1.2.3", "evil.com", "id 1234567", "one + two + three + four"]) {
    expect(cleanPhrase(bad)).toBeNull();
  }
});

it("reads a lesson, refusing one without harmless examples", () => {
  expect(readLesson("```json\n" + JSON.stringify({ ...lesson, phrases: ["Aaaa", "aaaa", 4] }) + "\n```")?.phrases).toEqual(["aaaa"]);
  expect(readLesson(JSON.stringify({ ...lesson, normals: [] }))).toBeNull();
  expect(readLesson(JSON.stringify({ attacks: "x" }))).toBeNull();
  expect(readLesson("sorry")).toBeNull();
});

it("never shows Gemini the blind exam", () => {
  const sent = SCENARIOS.map((s) => trainingPrompt(s, s.find)).join("\n");
  for (const c of blind.cases) for (const line of c.log) expect(sent).not.toContain(line);
  expect(scenarioById("ransomware")?.severity).toBe("Critical");
  expect(scenarioById("x")).toBeUndefined();
});
