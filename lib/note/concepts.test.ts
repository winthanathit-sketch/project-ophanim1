import { expect, it } from "vitest";
import file from "@/note-ai/concepts.json";
import { CONCEPT_RULES, conceptsIn } from "./concepts";
import { assess, SCENARIOS } from "./engine";

it("has rules that name real scenarios and ideas, and words that can match", () => {
  const ids = new Set(SCENARIOS.map((s) => s.id));
  for (const r of CONCEPT_RULES) {
    expect(ids.has(r.scenario), r.scenario).toBe(true);
    expect(r.all.length).toBeGreaterThan(1);
    for (const c of r.all) expect(Object.keys(file.concepts), c).toContain(c);
  }
  for (const w of Object.values(file.concepts).flat()) expect(w).toBe(w.toLowerCase());
});

it("understands the same act in other words and in Thai", () => {
  for (const line of ["vss snapshots erased", "all restore points were wiped", "ข้อมูลสำรองถูกลบทั้งหมด"]) expect(conceptsIn(line), line).toEqual(["inhibit-recovery"]);
  expect(conceptsIn("wrong password tried on many accounts")).toEqual(["password-spray"]);
});

it("holds back on routine work, a denial, and ideas far apart", () => {
  for (const line of ["old backups deleted by retention job", "backup finished, no files deleted", `backup finished ${"x ".repeat(60)} temp file deleted`, "snapshot created"]) expect(conceptsIn(line), line).toEqual([]);
  expect(conceptsIn("scheduled task runs unknown program")).toEqual(["persistence"]);
});

it("never decides on meaning alone", () => {
  const a = assess("2026-12-24 10:00:00 PC-1 user=dao hundreds of wrong passwords entered");
  expect([a.findings[0].meant, a.verdict, a.confidence]).toEqual([true, "UNDETERMINED", "Low"]);
});
