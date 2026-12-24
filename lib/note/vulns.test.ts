import { expect, it } from "vitest";
import { answer } from "./ask";
import { SCENARIOS, writeNote } from "./engine";
import { cveFact, cvesIn, EXPLOITED, lookUp, TACTICS, TECHNIQUES } from "./vulns";

const first = (q: string) => answer(q)[0];

it("holds clean data from the official lists", () => {
  expect(EXPLOITED.length).toBeGreaterThan(1500);
  expect(new Set(EXPLOITED.map((v) => v.id)).size).toBe(EXPLOITED.length);
  for (const v of EXPLOITED) {
    expect(cvesIn(v.id), v.id).toEqual([v.id]);
    expect(v.kind && v.product && /^\d{4}-\d\d-\d\d$/.test(v.added), v.id).toBeTruthy();
  }
  for (const t of TECHNIQUES.values()) for (const x of t.tactics) expect(TACTICS[x], t.id).toBeDefined();
});

it("knows every technique the scenarios name, by the same name", () => {
  for (const t of SCENARIOS.flatMap((s) => s.techniques)) expect(TECHNIQUES.has(t.id), t.id).toBe(true);
});

it("answers about a CVE by number, and does not call an unlisted one safe", () => {
  expect(first("cve-2021-44228 คืออะไร").text.th).toContain("Log4j");
  expect(first("CVE-2021-44228").text.en).toContain("including by ransomware");
  expect(first("CVE-2020-99999").text.en).toContain("does not mean it is safe");
  expect(cveFact("CVE-2020-99999").th).toContain("ไม่ได้แปลว่าปลอดภัย");
  expect(cvesIn("cve-2021-44228 CVE-2021-44228 CVE-21-1 xCVE-2021-44228")).toEqual(["CVE-2021-44228"]);
});

it("answers about a technique, its parent and its parts", () => {
  expect(first("T1059.001 คือ").title.en).toBe("T1059.001 Command and Scripting Interpreter: PowerShell");
  expect(first("t1059").text.en).toContain("- T1059.001 PowerShell");
  expect(first("T1078").text.th).toContain("เข้าถึงระบบ (initial-access)");
  expect(lookUp("T1999")).toEqual([]);
});

it("lists exploited holes by product or maker, or the latest", () => {
  expect(first("ช่องโหว่ Fortinet").title.en).toBe("Exploited vulnerabilities: Fortinet");
  expect(first("any exploited Exchange Server vulnerabilities?").text.en).toContain("Microsoft Exchange Server");
  expect(first("ช่องโหว่ล่าสุด").text.th).toContain(EXPLOITED[0].id);
  // Naming a product without asking about its holes is another question.
  expect(lookUp("ตั้งค่า Fortinet อย่างไร")).toEqual([]);
  expect(lookUp("ช่องโหว่คืออะไร")).toEqual([]);
  expect(lookUp("server patch policy for a new project")).toEqual([]);
  expect(lookUp("what are web server vulnerabilities?")).toEqual([]);
  // "IPs" are addresses here, not an intrusion prevention system.
  expect(answer("how do I block malicious IPs?").map((x) => x.id)).not.toContain("firewall");
  expect(first("what is an IPS?").id).toBe("firewall");
});

it("adds what is known of a CVE to the note, without claiming the target has it", () => {
  const note = writeNote("2026-12-24 10:00:00 IPS alert CVE-2021-44228 exploit attempt src=198.51.100.7 action=blocked", { caseId: "", analyst: "", now: new Date(0) }, { rules: [], wording: [] });
  expect(note.en).toContain("Exploited in real attacks (CISA KEV 2021-12-10)");
  expect(note.en).toContain("Whether the target runs a version this CVE affects");
  expect(note.th).toContain("มีการใช้โจมตีจริงแล้ว");
});
