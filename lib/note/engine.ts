/**
 * The note AI: an expert system that turns an alert or log into a Thai and an
 * English analyst note.
 *
 * What it knows is data, in note-ai/knowledge.json; how it reasons is here. It
 * runs in the browser and calls nothing, so a log never leaves the machine.
 * The knowledge holds plain phrases and never code or regular expressions, so
 * training it cannot make the page run anything or hang on a bad pattern.
 */
import knowledge from "@/note-ai/knowledge.json";
import { parseLog, type LogEvent, type ParsedLog } from "./parse";
import { renderNote } from "./render";

export interface Bilingual {
  th: string;
  en: string;
}
export type Severity = "Critical" | "High" | "Medium" | "Low";
export const SEVERITIES: readonly Severity[] = ["Critical", "High", "Medium", "Low"];
export type Verdict = "TP" | "BTP" | "FP" | "UNDETERMINED";
export type Confidence = "High" | "Medium" | "Low";
export type Outcome = "succeeded" | "stopped" | "unclear";

export interface Scenario {
  id: string;
  name: Bilingual;
  severity: Severity;
  /** The activity is an attack even with no sign that it worked. */
  attempt: boolean;
  /** Seeing it at all means it worked, unless every event was stopped. */
  certain: boolean;
  techniques: { id: string; name: string }[];
  /** Phrases; "a + b" needs both on one line. */
  find: string[];
  /** Harmless wording, cut from a line before searching it. Cutting rather
   *  than skipping the line means it cannot be used to hide a real finding. */
  ignore?: string[];
  analysis: Bilingual;
  steps: Bilingual[];
  unknowns: Bilingual[];
}
export const SCENARIOS = knowledge.scenarios as Scenario[];

/** A rule the team adds on the page. */
export interface TeamRule {
  id: string;
  /** Phrases separated by commas; any one of them triggers the rule. */
  find: string;
  severity: Severity | "";
  th: string;
  en: string;
}
/** Wording the team prefers, learned from an edit. */
export interface Wording {
  id: string;
  from: string;
  to: string;
}
/** A phrase learned in training on the page, added to a scenario's own. */
export interface Phrase {
  id: string;
  scenario: string;
  find: string;
}
export interface TeamKnowledge {
  rules: TeamRule[];
  wording: Wording[];
  phrases?: Phrase[];
}

export interface Finding {
  scenario: Scenario;
  outcome: Outcome;
  lines: string[];
}
export interface AuthFact {
  source: string;
  users: string[];
  failures: LogEvent[];
  success?: LogEvent;
}
export interface Assessment {
  parsed: ParsedLog;
  findings: Finding[];
  auth: AuthFact[];
  verdict: Verdict;
  severity: Severity;
  confidence: Confidence;
  rules: TeamRule[];
}
export interface NoteMeta {
  caseId: string;
  analyst: string;
  now: Date;
}

const RANK: Record<Severity, number> = { Critical: 3, High: 2, Medium: 1, Low: 0 };
const MIN_FAILURES = 3;
const SPRAY_USERS = 4;

const isWordChar = (c: string | undefined) => c !== undefined && /[a-z0-9]/.test(c);

/** Whether a phrase is in a line, as whole words where it starts or ends with
 *  a letter or digit. A plain scan, so no phrase can be slow. */
function hasPhrase(line: string, phrase: string): boolean {
  for (let at = line.indexOf(phrase); at >= 0; at = line.indexOf(phrase, at + 1)) {
    const before = isWordChar(phrase[0]) && isWordChar(line[at - 1]);
    const after = isWordChar(phrase.at(-1)) && isWordChar(line[at + phrase.length]);
    if (!before && !after) return true;
  }
  return false;
}

export function matches(line: string, find: string): boolean {
  const low = line.toLowerCase();
  const parts = find.toLowerCase().split(" + ").map((p) => p.trim()).filter(Boolean);
  return parts.length > 0 && parts.every((p) => hasPhrase(low, p));
}

/** Whether a line shows a scenario, once its harmless wording is cut. */
function shows(scenario: Scenario, raw: string, learned: Phrase[]): boolean {
  let line = raw.toLowerCase();
  for (const phrase of scenario.ignore ?? []) line = line.split(phrase.toLowerCase()).join(" ");
  const taught = learned.filter((p) => p.scenario === scenario.id).map((p) => p.find);
  return [...scenario.find, ...taught].some((f) => matches(line, f));
}

function authFacts(events: LogEvent[]): AuthFact[] {
  const bySource = new Map<string, AuthFact>();
  for (const event of events) {
    const source = event.src ?? event.user;
    if (!event.auth || !source) continue;
    const fact = bySource.get(source) ?? { source, users: [], failures: [] };
    bySource.set(source, fact);
    if (event.outcome === "failed") {
      fact.failures.push(event);
      if (event.user && !fact.users.includes(event.user)) fact.users.push(event.user);
    } else if (event.outcome === "ok" && fact.failures.length >= MIN_FAILURES) {
      fact.success ??= event;
    }
  }
  return [...bySource.values()].filter((f) => f.failures.length >= MIN_FAILURES);
}

function outcomeOf(scenario: Scenario, events: LogEvent[]): Outcome {
  const known = events.filter((e) => e.outcome);
  if (known.length > 0 && known.every((e) => e.outcome === "stopped" || e.outcome === "failed")) return "stopped";
  if (scenario.certain) return "succeeded";
  if (scenario.id === "malware" && known.some((e) => e.outcome === "ok")) return "succeeded";
  return "unclear";
}

function findScenarios(parsed: ParsedLog, auth: AuthFact[], learned: Phrase[]): Finding[] {
  const found = new Map<string, Finding>();
  const add = (id: string, outcome: Outcome, lines: string[]) => {
    const scenario = SCENARIOS.find((s) => s.id === id);
    if (scenario) found.set(id, { scenario, outcome, lines });
  };
  for (const scenario of SCENARIOS) {
    const hits = parsed.events.filter((e) => shows(scenario, e.raw, learned));
    if (hits.length > 0) add(scenario.id, outcomeOf(scenario, hits), hits.map((e) => e.raw));
  }
  for (const fact of auth) {
    const lines = fact.failures.map((e) => e.raw);
    const id = fact.users.length >= SPRAY_USERS ? "password-spray" : "brute-force";
    add(id, fact.success ? "unclear" : "stopped", lines);
    if (fact.success) add("account-compromise", "succeeded", [fact.success.raw]);
  }
  return [...found.values()].sort((a, b) => weight(b) - weight(a));
}

/** Findings that worked come first, then the more severe. */
function weight(f: Finding): number {
  return RANK[f.scenario.severity] + (f.outcome === "succeeded" ? 10 : 0);
}

const worst = (list: Severity[]): Severity =>
  list.reduce<Severity>((a, b) => (RANK[b] > RANK[a] ? b : a), "Low");

type Judgement = Pick<Assessment, "verdict" | "severity" | "confidence">;

function judge(parsed: ParsedLog, findings: Finding[]): Judgement {
  const { confirmed, authorised, falseAlarm } = parsed.statements;
  if (findings.length === 0) return { verdict: "UNDETERMINED", severity: "Low", confidence: "Low" };
  if (falseAlarm && !confirmed) return { verdict: "FP", severity: "Low", confidence: "Medium" };
  if (authorised && !confirmed) return { verdict: "BTP", severity: "Low", confidence: "Medium" };

  const worked = findings.filter((f) => f.outcome === "succeeded");
  if (worked.length > 0 || confirmed) {
    const list = worked.length > 0 ? worked : findings;
    return {
      verdict: "TP",
      severity: worst(list.map((f) => f.scenario.severity)),
      confidence: confirmed ? "High" : "Medium",
    };
  }
  if (findings.every((f) => f.outcome === "stopped")) {
    // A blocked call home still means something inside is infected.
    const inside = findings.some((f) => f.scenario.id === "c2" || f.scenario.id === "dns-tunnel");
    return { verdict: "TP", severity: inside ? "Medium" : "Low", confidence: "High" };
  }
  if (findings.every((f) => f.outcome === "stopped" || (f.scenario.attempt && f.scenario.id !== "phishing"))) {
    return { verdict: "TP", severity: "Low", confidence: "Medium" };
  }
  return { verdict: "UNDETERMINED", severity: "Medium", confidence: "Low" };
}

const ruleMatches = (rule: TeamRule, raw: string[]) => {
  const phrases = rule.find.split(",").map((p) => p.trim()).filter(Boolean);
  return raw.some((line) => phrases.some((p) => matches(line, p)));
};

export function assess(log: string, rules: TeamRule[] = [], learned: Phrase[] = []): Assessment {
  const parsed = parseLog(log);
  const auth = authFacts(parsed.events);
  const findings = findScenarios(parsed, auth, learned);
  const applied = rules.filter((r) => ruleMatches(r, log.split("\n")));
  const judged = judge(parsed, findings);
  const forced = applied.map((r) => r.severity).filter((s): s is Severity => s !== "");
  return {
    parsed,
    findings,
    auth,
    ...judged,
    severity: forced.length > 0 ? worst(forced) : judged.severity,
    rules: applied,
  };
}

/** Write the note in both languages. */
export function writeNote(log: string, meta: NoteMeta, team: TeamKnowledge): Bilingual {
  const assessment = assess(log, team.rules, team.phrases);
  const reword = (text: string) =>
    team.wording.reduce((out, w) => (w.from ? out.split(w.from).join(w.to) : out), text);
  return {
    th: reword(renderNote(assessment, meta, "th")),
    en: reword(renderNote(assessment, meta, "en")),
  };
}

/** Every sentence the knowledge can put in a note. Only these can be reworded
 *  by learning, which keeps case data out of what is learned. */
export function knownSentences(): Set<string> {
  const all = new Set<string>();
  for (const s of SCENARIOS) {
    for (const text of [s.analysis, ...s.steps, ...s.unknowns]) {
      all.add(text.th);
      all.add(text.en);
    }
  }
  return all;
}

const bare = (line: string) => line.replace(/^\s*-\s*/, "").trim();

/**
 * Wording changes in an edited note: a known sentence that disappeared, and the
 * new line in the same place.
 */
export function proposeWording(before: string, after: string): { from: string; to: string }[] {
  const known = [...knownSentences()];
  const old = before.split("\n");
  const now = after.split("\n");
  const kept = new Set(old);
  const added = now.map((line, i) => ({ line, i })).filter(({ line }) => bare(line) && !kept.has(line));
  const gone = old.filter((line) => bare(line) && !now.includes(line));
  return gone.slice(0, added.length).flatMap((line, i) => {
    const from = known.find((k) => line.includes(k));
    if (!from) return [];
    const [head, tail] = line.split(from);
    const text = added[i].line;
    const framed = text.startsWith(head) && text.endsWith(tail);
    const to = framed ? text.slice(head.length, text.length - tail.length).trim() : bare(text);
    return to && to !== from ? [{ from, to }] : [];
  });
}

