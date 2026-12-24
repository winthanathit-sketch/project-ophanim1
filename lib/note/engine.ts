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
import { findChain, type Chain, type Stage } from "./chain";
import { conceptsIn } from "./concepts";
import { parseLog, type LogEvent, type ParsedLog } from "./parse";
import { renderNote } from "./render";
import { findSignals, looksGuessed, type Signal } from "./signals";
import { cvesIn } from "./vulns";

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
  /** Where in an attack it belongs, for joining findings into one story. */
  stage: Stage;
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
/** Wording the admin asks for. It changes how notes read, not what is known. */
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
  /** Understood from its meaning, with no phrase or measurement behind it. */
  meant: boolean;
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
  /** Set when several findings read as one attack. */
  chain: Chain | null;
  /** What was measured rather than read: rhythm, randomness, size, spelling. */
  signals: Signal[];
  /** CVE numbers written in the log. */
  cves: string[];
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

function successMatchesAuth(fact: AuthFact, user: string | undefined): boolean {
  if (!user || !fact.users.includes(user)) return false;
  const attempts = fact.failures.filter((failure) => failure.user === user);
  const repeated = attempts.length >= MIN_FAILURES && looksGuessed(attempts, MIN_FAILURES);
  const spray = fact.users.length >= SPRAY_USERS && looksGuessed(fact.failures, MIN_FAILURES);
  return repeated || spray;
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
    } else if (event.outcome === "ok" && successMatchesAuth(fact, event.user)) {
      fact.success ??= event;
    }
  }
  return [...bySource.values()].filter((f) => {
    if (f.failures.length < MIN_FAILURES || !looksGuessed(f.failures, MIN_FAILURES)) return false;
    if (f.users.length >= SPRAY_USERS) return true;
    // Several users behind a shared gateway do not establish guessing against
    // one account. Require repeated failures for the same identified account.
    return f.users.some((user) => {
      const attempts = f.failures.filter((event) => event.user === user);
      return attempts.length >= MIN_FAILURES && looksGuessed(attempts, MIN_FAILURES);
    });
  });
}

function outcomeOf(scenario: Scenario, events: LogEvent[]): Outcome {
  const known = events.filter((e) => e.outcome);
  if (known.length > 0 && known.every((e) => e.outcome === "stopped" || e.outcome === "failed")) return "stopped";
  if (scenario.certain) return "succeeded";
  if (scenario.id === "malware" && known.some((e) => e.outcome === "ok")) return "succeeded";
  return "unclear";
}

function findScenarios(parsed: ParsedLog, auth: AuthFact[], learned: Phrase[], signals: Signal[]): Finding[] {
  const found = new Map<string, Finding>();
  const add = (id: string, outcome: Outcome, lines: string[], meant = false) => {
    const scenario = SCENARIOS.find((s) => s.id === id);
    if (scenario) found.set(id, { scenario, outcome, lines, meant });
  };
  for (const scenario of SCENARIOS) {
    const measured = new Set(signals.filter((s) => s.scenario === scenario.id).flatMap((s) => s.events));
    const hits = parsed.events.filter((e) => measured.has(e) || shows(scenario, e.raw, learned));
    if (hits.length > 0) add(scenario.id, outcomeOf(scenario, hits), hits.map((e) => e.raw));
  }
  // Meaning is weaker proof than a known phrase, so it never replaces one, and
  // never says by itself that something worked.
  const meant = parsed.events.map((e) => ({ e, ids: conceptsIn(e.raw) }));
  for (const id of new Set(meant.flatMap((m) => m.ids))) {
    const hits = meant.filter((m) => m.ids.includes(id)).map((m) => m.e);
    const scenario = SCENARIOS.find((s) => s.id === id);
    if (scenario && !found.has(id)) add(id, outcomeOf({ ...scenario, certain: false }, hits), hits.map((e) => e.raw), true);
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

/** When nothing is known to have worked and the events are not one attack. */
function judgeAttempts(findings: Finding[]): Judgement {
  if (findings.every((f) => f.meant)) {
    const stopped = findings.every((f) => f.outcome === "stopped");
    return { verdict: "UNDETERMINED", severity: stopped ? "Low" : "Medium", confidence: "Low" };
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

function judge(parsed: ParsedLog, findings: Finding[], chain: Chain | null): Judgement {
  const { confirmed, authorised, falseAlarm } = parsed.statements;
  if (findings.length === 0) return { verdict: "UNDETERMINED", severity: "Low", confidence: "Low" };
  if (falseAlarm && !confirmed) return { verdict: "FP", severity: "Low", confidence: "Medium" };
  if (authorised && !confirmed) return { verdict: "BTP", severity: "Low", confidence: "Medium" };

  const worked = findings.filter((f) => f.outcome === "succeeded");
  if (worked.length > 0 || confirmed) {
    const list = worked.length > 0 ? worked : findings;
    return {
      verdict: "TP",
      severity: worst([...list, ...(chain?.findings ?? [])].map((f) => f.scenario.severity)),
      confidence: confirmed ? "High" : "Medium",
    };
  }
  // Each step alone proves little. Three stages on one user or machine do.
  if (chain) {
    return { verdict: "TP", severity: worst(["High", ...chain.findings.map((f) => f.scenario.severity)]), confidence: chain.inOrder ? "High" : "Medium" };
  }
  return judgeAttempts(findings);
}

const ruleMatches = (rule: TeamRule, raw: string[]) => {
  const phrases = rule.find.split(",").map((p) => p.trim()).filter(Boolean);
  return raw.some((line) => phrases.some((p) => matches(line, p)));
};

export function assess(log: string, rules: TeamRule[] = [], learned: Phrase[] = []): Assessment {
  const parsed = parseLog(log);
  const auth = authFacts(parsed.events);
  const signals = findSignals(parsed.events);
  const findings = findScenarios(parsed, auth, learned, signals);
  const applied = rules.filter((r) => ruleMatches(r, log.split("\n")));
  const chain = findChain(findings, parsed.events);
  const judged = judge(parsed, findings, chain);
  const forced = applied.map((r) => r.severity).filter((s): s is Severity => s !== "");
  return {
    parsed,
    findings,
    auth,
    chain,
    signals,
    cves: cvesIn(log),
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
