// The exam: every case in note-ai/cases.json, judged by the current knowledge,
// and the rules that keep the training files safe to publish.
import { describe, expect, it } from "vitest";
import blind from "@/note-ai/blind.json";
import training from "@/note-ai/cases.json";
import knowledge from "@/note-ai/knowledge.json";
import topics from "@/note-ai/topics.json";
import { assess, proposeWording, writeNote, type TeamKnowledge } from "./engine";

const meta = { caseId: "C-1", analyst: "A", now: new Date(0) };
const NO_TEAM: TeamKnowledge = { rules: [], wording: [] };

describe("training cases", () => {
  it.each(training.cases.map((c) => [c.id, c] as const))("%s", (_, c) => {
    const log = c.log.join("\n");
    const a = assess(log);
    expect({ verdict: a.verdict, severity: a.severity, scenarios: a.findings.map((f) => f.scenario.id).sort() }).toEqual({
      verdict: c.expect.verdict,
      severity: c.expect.severity,
      scenarios: [...c.expect.scenarios].sort(),
    });
    const expected = c.expect as { contains?: string[]; absent?: string[] };
    for (const text of Object.values(writeNote(log, meta, NO_TEAM))) {
      for (const want of expected.contains ?? []) expect(text).toContain(want);
      for (const not of expected.absent ?? []) expect(text).not.toContain(not);
      expect(text).not.toMatch(/undefined|null|NaN/);
    }
  });
});

describe("training files are safe to publish", () => {
  const all = JSON.stringify([training, blind, knowledge, topics]);

  it("uses only example addresses, domains and secrets", () => {
    const ips = all.match(/(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g) ?? [];
    const example = /^(?:192\.0\.2|198\.51\.100|203\.0\.113|10\.\d+\.\d+)\.\d+$/;
    expect(ips.filter((ip) => !example.test(ip))).toEqual([]);
    const hosts = [...all.matchAll(/(?:@|:\/\/|domain=)((?:[\w-]+\.)+[a-z]{2,})/gi)].map((m) => m[1]);
    expect(hosts.filter((h) => !/(?:^|\.)example\.(?:com|net|org)$/.test(h))).toEqual([]);
    expect(all).not.toMatch(/sk-[\w-]{10,}|AKIA[A-Z0-9]{12,}|ghp_\w{20,}|AIza[\w-]{20,}|-----BEGIN/);
  });

  it("is complete in both languages, with valid ids and no duplicates", () => {
    const ids = knowledge.scenarios.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of knowledge.scenarios) {
      expect(["Low", "Medium", "High", "Critical"]).toContain(s.severity);
      expect(s.find.length).toBeGreaterThan(0);
      for (const f of s.find) expect(f.trim().length).toBeGreaterThan(2);
      for (const t of s.techniques) expect(t.id).toMatch(/^T\d{4}(?:\.\d{3})?$/);
      for (const text of [s.name, s.analysis, ...s.steps, ...s.unknowns]) {
        expect(text.th).toMatch(/[\u0e00-\u0e7f]/);
        expect(text.en.length).toBeGreaterThan(3);
      }
      expect(training.cases.some((c) => (c.expect.scenarios as string[]).includes(s.id)), `${s.id} has a case`).toBe(true);
    }
  });
});

describe("team knowledge", () => {
  const rule = { id: "1", find: "crown01, vault", severity: "Critical" as const, th: "ระบบสำคัญ", en: "Key system" };

  it("applies the team's rules and wording", () => {
    const note = writeNote("Port scan on CROWN01 src=198.51.100.4", meta, { rules: [rule], wording: [{ id: "2", from: "Critical", to: "P1" }] });
    expect(note.en).toContain("Severity : P1");
    expect(note.en).toContain("Key system");
    expect(note.th).toContain("ระบบสำคัญ");
  });

  it("learns only wording that came from its own knowledge", () => {
    const before = writeNote("Alert: ransomware", meta, NO_TEAM).en;
    const step = knowledge.scenarios.find((s) => s.id === "ransomware")!.steps[0].en;
    expect(proposeWording(before, before.replace(step, "Unplug it"))).toEqual([{ from: step, to: "Unplug it" }]);
    expect(proposeWording(before, before.replace("Analyst : A", "Analyst : Somchai"))).toEqual([]);
  });
});
