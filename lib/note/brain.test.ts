import { expect, it } from "vitest";
import blind from "@/note-ai/blind.json";
import training from "@/note-ai/cases.json";
import { areas, practice, scoreOf, sitBlindExam, sitTrainingExam, type BlindResult } from "./brain";
import { SCENARIOS } from "./engine";

it("marks the blind exam without requiring a pass", () => {
  const results = sitBlindExam();
  const s = scoreOf(results);
  expect(s.total).toBe(blind.cases.length);
  expect(s.attacks + s.normals).toBe(s.total);
  expect(s.noticed).toBeLessThanOrEqual(s.attacks);
  expect(results.every((r) => r.attack || r.mark !== "missed")).toBe(true);
});

it("counts each kind of answer", () => {
  const r = (attack: boolean, mark: BlindResult["mark"]) => ({ attack, mark }) as BlindResult;
  expect(scoreOf([r(true, "right"), r(true, "partial"), r(true, "missed"), r(false, "right"), r(false, "false-alarm")])).toEqual({
    right: 2, total: 5, attacks: 3, noticed: 2, normals: 2, falseAlarms: 1,
  });
});

it("keeps the blind exam out of training", () => {
  const taught = new Set(training.cases.map((c) => c.log.join("\n")));
  expect(blind.cases.filter((c) => taught.has(c.log.join("\n")))).toEqual([]);
});

it("passes the training exam and places every scenario in one area", () => {
  const t = sitTrainingExam();
  expect(t.passed).toBe(t.total);
  expect(areas().flatMap((a) => a.scenarios)).toHaveLength(SCENARIOS.length);
  expect(areas([{ ...SCENARIOS[0], id: "new" }]).at(-1)?.id).toBe("other");
  const cases = practice().get("sql-injection")!;
  expect(cases).toBeGreaterThan(0);
  // A phrase taught on the page counts too, so the brain grows with it.
  expect(practice([{ id: "x", scenario: "sql-injection", find: "x" }]).get("sql-injection")).toBe(cases + 1);
});
