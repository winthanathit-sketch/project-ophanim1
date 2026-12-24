/**
 * Joins findings into one attack. A senior analyst reads five small alerts on
 * one user as one intrusion; this does the same. Findings are joined only when
 * they share a user, an address or a named machine and were not stopped, so
 * unrelated events pasted together stay apart.
 */
import type { Bilingual, Finding } from "./engine";
import type { LogEvent } from "./parse";
import { timeOf } from "./signals";
import { longestRise, unionFind } from "./text";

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
  /** What joins the findings, as written in the log, the busiest first. */
  links: string[];
  stages: Stage[];
  findings: Finding[];
  /** The stages also happened in the order attacks run. */
  inOrder: boolean;
}

const IP = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g;
/** Shared accounts appear everywhere, so they join nothing. */
const COMMON = new Set(["system", "root", "administrator", "admin", "unknown", "www-data"]);
/** Equipment that reports on others. Its name is on unrelated events. */
const REPORTER = /^(?:fw|fgt|pa-?\d|ids|ips|waf|proxy|dns|dc|siem|edge|sw|vpn|mail|smtp|ndr|edr)[\w-]*\d/i;
/** An account without its domain: CORP\\Administrator and administrator@corp
 *  are the same shared account. */
const bare = (name: string) => name.toLowerCase().replace(/^.*\\/, "").replace(/@.*$/, "");
const LINKS_SHOWN = 3;
const IN_ORDER = 4;

/** The users, addresses and numbered machines in an event. An actor did
 *  something; any other address was only touched, and a busy server is touched
 *  by everyone. */
function linksOf(event: LogEvent): { name: string; actor: boolean }[] {
  const host = event.source && /\d/.test(event.source) && !REPORTER.test(event.source) ? [event.source] : [];
  const actors = [event.user, ...host, event.src].filter((v): v is string => Boolean(v));
  const touched = (event.raw.match(IP) ?? []).filter((ip) => !actors.includes(ip));
  return [...actors.map((name) => ({ name, actor: true })), ...touched.map((name) => ({ name, actor: false }))]
    .filter((l) => !COMMON.has(bare(l.name)));
}

/** When each finding began: by the clock, or by its place in the log when any
 *  time is missing. Pasted logs are often out of order. */
function startsOf(findings: Finding[], events: LogEvent[]): number[] {
  const own = findings.map((f) => events.map((e, i) => ({ i, at: timeOf(e), mine: f.lines.includes(e.raw) })).filter((e) => e.mine));
  const timed = own.every((list) => list.every((e) => e.at !== null));
  return own.map((list) => Math.min(...list.map((e) => (timed ? e.at! : e.i))));
}

/** Findings are joined through any shared name, directly or by way of another
 *  finding, so an attack is followed from one user or machine to the next. */
export function findChain(findings: Finding[], events: LogEvent[]): Chain | null {
  const live = findings.filter((f) => f.outcome !== "stopped");
  const groups = unionFind(live.length);
  const owners = new Map<string, { name: string; ids: Set<number>; actors: Set<number> }>();
  const first = startsOf(live, events);
  for (const [i, finding] of live.entries()) {
    for (const { name, actor } of events.filter((e) => finding.lines.includes(e.raw)).flatMap(linksOf)) {
      const owner = owners.get(name.toLowerCase()) ?? { name, ids: new Set<number>(), actors: new Set<number>() };
      owner.ids.add(i);
      if (actor) owner.actors.add(i);
      owners.set(name.toLowerCase(), owner);
    }
  }
  // A name joins findings only when it acted in one of them.
  for (const { ids, actors } of owners.values()) {
    const [lead] = actors;
    if (lead !== undefined) for (const i of ids) groups.join(lead, i);
  }
  const chains = [...new Set(live.map((_, i) => groups.find(i)))].map((root): Chain => {
    const ids = live.map((_, i) => i).filter((i) => groups.find(i) === root);
    const seen = new Set(ids.map((i) => live[i].scenario.stage));
    const shared = [...owners.values()].filter((o) => o.ids.size > 1 && o.actors.size > 0 && ids.some((i) => o.ids.has(i)));
    const inTime = [...ids].sort((a, b) => first[a] - first[b]).map((i) => ORDER.indexOf(live[i].scenario.stage));
    return {
      links: shared.sort((a, b) => b.ids.size - a.ids.size).slice(0, LINKS_SHOWN).map((o) => o.name),
      stages: ORDER.filter((s) => seen.has(s)),
      findings: ids.map((i) => live[i]),
      inOrder: longestRise(inTime) >= IN_ORDER,
    };
  });
  const best = chains.sort((a, b) => b.stages.length - a.stages.length || b.findings.length - a.findings.length)[0];
  return best && best.stages.length >= MIN_STAGES ? best : null;
}
