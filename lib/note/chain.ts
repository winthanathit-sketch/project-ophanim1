/**
 * Joins findings into one attack. A senior analyst reads five small alerts on
 * one user as one intrusion; this does the same. Findings are joined only when
 * they share a user, an address or a named machine and were not stopped, so
 * unrelated events pasted together stay apart.
 */
import type { Bilingual, Finding } from "./engine";
import type { LogEvent } from "./parse";

export type Stage = "entry" | "run" | "persist" | "hide" | "spread" | "damage";
export const STAGES: Record<Stage, Bilingual> = {
  entry: { th: "เข้าถึงระบบ", en: "getting in" },
  run: { th: "รันโค้ด", en: "running code" },
  persist: { th: "ฝังตัวและควบคุม", en: "staying in control" },
  hide: { th: "ซ่อนตัว", en: "hiding" },
  spread: { th: "ขโมยสิทธิ์และขยายวง", en: "stealing access and spreading" },
  damage: { th: "สร้างความเสียหาย", en: "doing damage" },
};
const ORDER = Object.keys(STAGES) as Stage[];
/** Two stages happen by chance; three on the same thing seldom do. */
const MIN_STAGES = 3;

export interface Chain {
  /** What the findings have in common, as written in the log. */
  link: string;
  stages: Stage[];
  findings: Finding[];
}

const IP = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g;
/** Shared accounts and products appear everywhere, so they join nothing. */
const COMMON = new Set(["system", "root", "administrator", "admin", "unknown", "www-data"]);

/** The users, addresses and numbered machines an event is about. */
function linksOf(event: LogEvent): string[] {
  const host = event.source && /\d/.test(event.source) ? [event.source] : [];
  const all = [...(event.user ? [event.user] : []), ...host, ...(event.raw.match(IP) ?? [])];
  return all.filter((v) => !COMMON.has(v.toLowerCase()));
}

export function findChain(findings: Finding[], events: LogEvent[]): Chain | null {
  const byLink = new Map<string, { name: string; findings: Set<Finding> }>();
  for (const finding of findings) {
    if (finding.outcome === "stopped") continue;
    for (const event of events) {
      if (!finding.lines.includes(event.raw)) continue;
      for (const name of linksOf(event)) {
        const entry = byLink.get(name.toLowerCase()) ?? { name, findings: new Set<Finding>() };
        entry.findings.add(finding);
        byLink.set(name.toLowerCase(), entry);
      }
    }
  }
  const chains = [...byLink.values()].map(({ name, findings: set }): Chain => {
    const seen = new Set([...set].map((f) => f.scenario.stage));
    return { link: name, stages: ORDER.filter((s) => seen.has(s)), findings: [...set] };
  });
  const best = chains.sort((a, b) => b.stages.length - a.stages.length || b.findings.length - a.findings.length)[0];
  return best && best.stages.length >= MIN_STAGES ? best : null;
}
