/**
 * How good the note AI is, measured on the spot by sitting it two exams.
 *
 * The training exam must be passed before anything ships, so it always shows
 * 100% and says only that nothing was forgotten. The blind exam is kept out of
 * training, so its score is the honest one.
 */
import blind from "@/note-ai/blind.json";
import training from "@/note-ai/cases.json";
import { assess, SCENARIOS, type Bilingual, type Phrase, type Scenario } from "./engine";

export type Mark = "right" | "partial" | "missed" | "false-alarm";

export interface BlindResult {
  id: string;
  name: Bilingual;
  attack: boolean;
  mark: Mark;
  /** Scenarios the AI saw, and those it should have seen. */
  saw: string[];
  should: string[];
}
export interface Area {
  id: string;
  name: Bilingual;
  scenarios: Scenario[];
}

const AREAS: { id: string; name: Bilingual; members: string[] }[] = [
  { id: "before", name: { th: "สำรวจและหลอกล่อ", en: "Scouting and lures" }, members: ["port-scan", "web-scan", "phishing", "voice-phishing", "payment-fraud", "rogue-wifi", "arp-spoofing", "usb-threat", "exposed-service"] },
  { id: "identity", name: { th: "บัญชีและรหัสผ่าน", en: "Accounts and passwords" }, members: ["brute-force", "password-spray", "account-compromise", "impossible-travel", "mfa-fatigue", "credential-dump", "kerberoasting", "dcsync", "token-theft", "credential-stuffing", "ad-recon", "forged-ticket", "adcs-abuse", "ntlm-relay", "decoy-touched"] },
  { id: "web", name: { th: "เว็บและแอป", en: "Web and apps" }, members: ["sql-injection", "web-exploit", "web-shell", "xss", "api-abuse", "supply-chain"] },
  { id: "cloud", name: { th: "คลาวด์และคอนเทนเนอร์", en: "Cloud and containers" }, members: ["container-escape", "k8s-abuse", "cloud-credentials", "cloud-exposure"] },
  { id: "malware", name: { th: "มัลแวร์และการควบคุม", en: "Malware and control" }, members: ["malware", "powershell", "lolbin", "c2", "dns-tunnel", "cryptomining", "click-to-run", "privilege-escalation", "process-injection", "dll-sideloading"] },
  { id: "hiding", name: { th: "ฝังตัวและซ่อนตัว", en: "Staying and hiding" }, members: ["persistence", "new-admin", "defense-disabled", "log-cleared", "lateral-movement", "mail-forwarding", "remote-tool"] },
  { id: "impact", name: { th: "ความเสียหาย", en: "Damage" }, members: ["ransomware", "inhibit-recovery", "exfiltration", "data-destruction", "ddos", "insider-collection", "ot-command"] },
];

/** Every scenario by area. One that training adds lands in "other". */
export function areas(scenarios: Scenario[] = SCENARIOS): Area[] {
  const known = new Set(AREAS.flatMap((a) => a.members));
  const other = scenarios.filter((s) => !known.has(s.id));
  const grouped = AREAS.map(({ id, name, members }) => ({ id, name, scenarios: scenarios.filter((s) => members.includes(s.id)) }));
  return other.length ? [...grouped, { id: "other", name: { th: "อื่น ๆ", en: "Other" }, scenarios: other }] : grouped;
}

type Case = (typeof blind.cases)[number];

function markOf(c: Case, saw: string[], verdict: string): Mark {
  if (c.kind === "normal") {
    // Seeing the pattern and calling it authorised is the right answer.
    return saw.length > 0 && verdict !== "BTP" && verdict !== "FP" ? "false-alarm" : "right";
  }
  const hits = c.expect.scenarios.filter((s) => (saw as string[]).includes(s)).length;
  if (hits === 0) return "missed";
  return hits === c.expect.scenarios.length && verdict === c.expect.verdict ? "right" : "partial";
}

export function sitBlindExam(learned: Phrase[] = []): BlindResult[] {
  return blind.cases.map((c) => {
    const result = assess(c.log.join("\n"), [], learned);
    const saw = result.findings.map((f) => f.scenario.id);
    return { id: c.id, name: c.name, attack: c.kind === "attack", mark: markOf(c, saw, result.verdict), saw, should: c.expect.scenarios };
  });
}

export function sitTrainingExam(learned: Phrase[] = []): { passed: number; total: number } {
  const passed = training.cases.filter((c) => {
    const a = assess(c.log.join("\n"), [], learned);
    return a.verdict === c.expect.verdict && a.severity === c.expect.severity;
  }).length;
  return { passed, total: training.cases.length };
}

export interface Score {
  /** Fully right answers, of all blind cases. */
  right: number;
  total: number;
  attacks: number;
  /** Attacks noticed, even if the verdict was not exact. */
  noticed: number;
  normals: number;
  falseAlarms: number;
}

export function scoreOf(results: BlindResult[]): Score {
  const count = (test: (r: BlindResult) => boolean) => results.filter(test).length;
  return {
    right: count((r) => r.mark === "right"),
    total: results.length,
    attacks: count((r) => r.attack),
    noticed: count((r) => r.attack && r.mark !== "missed"),
    normals: count((r) => !r.attack),
    falseAlarms: count((r) => r.mark === "false-alarm"),
  };
}

/** How many training cases taught each scenario. */
export function practice(): Map<string, number> {
  const counts = new Map<string, number>();
  for (const c of training.cases) {
    for (const s of c.expect.scenarios as string[]) counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  return counts;
}
