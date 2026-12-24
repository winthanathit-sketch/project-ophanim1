/**
 * VirusTotal's opinion of a note's outside indicators, through the checks this
 * app already has. It runs only when a person asks, because it tells those
 * services which indicators are being looked at. The answer goes in the note as
 * evidence: it does not change the verdict, and it is never used for training.
 */
import { detectIOC, type LookupType } from "@/lib/ioc";
import { checkUrlFor } from "@/lib/ti/endpoints";
import type { SourceResult } from "@/lib/ti/types";
import type { Bilingual } from "./engine";
import { parseLog } from "./parse";
import { defang } from "./render";

/** VirusTotal's free key allows four lookups a minute. */
export const LOOKUP_LIMIT = 4;
const MARK = "VirusTotal";

export interface Reputation {
  ioc: string;
  /** "12/94", or null when VirusTotal gave no count. */
  detections: string | null;
  state: "found" | "unknown" | "unavailable";
}

/** The indicators in a log that can be looked up, hashes first. */
export function lookupable(log: string): { ioc: string; kind: LookupType }[] {
  const order: LookupType[] = ["hash", "domain", "ip"];
  return parseLog(log)
    .iocs.map((ioc) => ({ ioc, kind: detectIOC(ioc) }))
    .filter((x): x is { ioc: string; kind: LookupType } => x.kind !== null && x.kind !== "url")
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

/** Read VirusTotal's part out of a check's result. */
export function readVirusTotal(ioc: string, result: { sources?: SourceResult[] }): Reputation {
  const source = result.sources?.find((s) => s.source.id === "virustotal");
  if (source?.status !== "ok") return { ioc, detections: null, state: "unavailable" };
  const detections = /^\d+\/\d+/.exec(source.summary ?? "")?.[0] ?? null;
  return { ioc, detections, state: detections ? "found" : "unknown" };
}

export async function lookUp(ioc: string, kind: LookupType): Promise<Reputation> {
  try {
    const res = await fetch(checkUrlFor(kind, ioc));
    if (!res.ok) return { ioc, detections: null, state: "unavailable" };
    return readVirusTotal(ioc, (await res.json()) as { sources?: SourceResult[] });
  } catch {
    return { ioc, detections: null, state: "unavailable" };
  }
}

const TEXT: Record<Reputation["state"], (r: Reputation) => Bilingual> = {
  found: (r) => ({ th: `${r.detections} เจ้าแจ้งว่าอันตราย`, en: `${r.detections} vendors flagged it` }),
  unknown: () => ({ th: "ไม่มีข้อมูล", en: "no record" }),
  unavailable: () => ({ th: "ตรวจไม่ได้ในตอนนี้", en: "could not be checked" }),
};

/** Put the results at the end of the evidence, replacing any earlier ones. */
export function addReputation(note: string, lang: keyof Bilingual, results: Reputation[]): string {
  const lines = note.split("\n").filter((l) => !l.startsWith(`- ${MARK} `));
  const at = lines.findIndex((l) => l.startsWith("6. "));
  if (at < 0) return note;
  const added = results.map((r) => `- ${MARK} ${defang(r.ioc)}: ${TEXT[r.state](r)[lang]}`);
  return [...lines.slice(0, at), ...added, ...lines.slice(at)].join("\n");
}
