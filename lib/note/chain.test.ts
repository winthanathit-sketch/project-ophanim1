import { expect, it } from "vitest";
import { assess, SCENARIOS, writeNote } from "./engine";
import { STAGES } from "./chain";

const log = (...lines: string[]) => lines.map((l, i) => `2026-12-24 10:0${i}:00 ${l}`).join("\n");
const STEPS = ["PC-31 mail phishing link opened user=dao", "PC-31 powershell.exe -enc AAAA user=dao", "PC-31 schtasks /create /tn upd user=dao"];

it("knows the stage of every scenario", () => {
  for (const s of SCENARIOS) expect(Object.keys(STAGES), s.id).toContain(s.stage);
});

it("reads three stages on one user as one attack, and says so in both notes", () => {
  const a = assess(log(...STEPS));
  expect(a.chain).toMatchObject({ links: expect.arrayContaining(["dao"]), stages: ["entry", "run", "persist"] });
  expect([a.verdict, a.severity]).toEqual(["TP", "High"]);
  const note = writeNote(log(...STEPS), { caseId: "", analyst: "", now: new Date(0) }, { rules: [], wording: [] });
  expect(note.en).toContain("joined by dao, PC-31 and cover 3 stages: getting in");
  expect(note.th).toContain("เชื่อมกันด้วย dao, PC-31 และครอบคลุม 3 ขั้น");
});

it("does not take a shared target for a shared attacker", () => {
  const target = ["PC-1 phishing link opened user=a1 dst=10.1.9.9", "PC-2 uac bypass detected user=b2 dst=10.1.9.9", "PC-3 schtasks /create user=c3 dst=10.1.9.9"];
  expect(assess(log(...target)).chain).toBeNull();
});

it("orders the steps by the clock, not by where they were pasted", () => {
  const steps = [...STEPS, "PC-31 lsass dump by procdump user=dao"];
  const lines = log(...steps).split("\n");
  expect(assess([...lines].reverse().join("\n")).chain?.inOrder).toBe(true);
  const backwards = log(...[...steps].reverse());
  expect(assess(backwards).chain?.inOrder).toBe(false);
});

it("keeps apart what only looks joined", () => {
  const apart = [
    STEPS.slice(0, 2),
    STEPS.map((l, i) => l.replace("PC-31", `PC-3${i}`).replace("dao", `user${i}`)),
    STEPS.map((l) => `${l} action=blocked`),
    // Shared accounts and product names join nothing.
    STEPS.map((l, i) => l.replace("PC-31", "EDR").replace("dao", "SYSTEM") + ` id=${i}`),
    STEPS.map((l, i) => l.replace("PC-31", `PC-3${i}`).replace("dao", String.raw`CORP\Administrator`)),
  ];
  for (const lines of apart) expect(assess(log(...lines)).chain).toBeNull();
  expect(assess(`${log(...STEPS)}\nNote: authorized penetration test approved by CISO`).verdict).toBe("BTP");
});
