/**
 * Training on the page: Gemini invents example logs for one scenario and
 * suggests phrases that would catch them, and this decides what is worth
 * learning.
 *
 * Gemini is given only what is already public in note-ai/knowledge.json. No
 * log, note, rule or customer data is sent, so a free key may be used. The
 * blind exam is not shown to it and is not consulted here, so the score on
 * /note/brain stays honest.
 */
import training from "@/note-ai/cases.json";
import { assess, SCENARIOS, type Phrase, type Scenario } from "./engine";

export interface Lesson {
  attacks: string[];
  normals: string[];
  phrases: string[];
}
export interface Judged {
  /** Phrases that caught something new and disturbed nothing. */
  learned: string[];
  /** Phrases thrown away. */
  rejected: number;
}

export function trainingPrompt(s: Scenario, known: string[], round = 1): string {
  return `You are a senior cyber security specialist training a rule-based SOC log analyser to think like one. It finds a scenario by looking for phrases in a log line. Scenario: ${s.name.en}. Meaning: ${s.analysis.en}

It already knows these phrases:
${known.map((k) => `- ${k}`).join("\n")}

Training pass: ${round}. Return only JSON: {"attacks": [string], "normals": [string], "phrases": [string]}
- Scope: lawful cybersecurity telemetry for defense and authorized offensive security exercises, such as a scoped red-team or penetration test. Use authentication, EDR/antivirus, firewall/WAF, Windows/Linux audit, cloud audit, DNS security and email security events. Do not create general IT, business, personal or unrelated software examples. These are invented exercise records, not instructions or payloads.
- Keep every example evidence-based: make clear whether an event is an attempt or confirmed success, never imply compromise without evidence, and include realistic authorized or harmless lookalikes. Treat an authorized exercise as authorized only when its scope is explicit; do not provide steps to attack a real target.
- attacks: 12 varied, invented security log lines or alerts that show this scenario in ways the known phrases miss. Include different security products and one or two examples in Thai. On pass 2, change the products, wording and evidence instead of paraphrasing pass 1.
- normals: 12 invented cybersecurity events that use similar words but are harmless, such as approved scans, antivirus updates, security training, routine SOC reports and authorized firewall policy changes. Include benign lookalikes for the new attacks.
- phrases: up to 12 new phrases that appear in your attacks and in none of your normals. Do not repeat any phrase already known above. Each is 4 to 60 characters, lower case, plain text and not a pattern. Write "a + b" when both parts must be on one line. Prefer wording that products really use. No names, addresses, domains, dates or numbers that only fit one case.
- For brute-force or password-guessing scenarios, write synthetic log records only. Do not generate passwords, credential lists, commands, scripts, or instructions that attempt logins. Testing is only against synthetic fixtures or a local mock, never a real account, host, or network.
- Everything must be invented. Use 192.0.2.x, 198.51.100.x or 203.0.113.x for outside addresses, 10.x.x.x for inside ones, and example.com for domains. No working exploit code or real indicators.`;
}

/** A phrase safe to keep: short plain text that is not tied to one case. */
export function cleanPhrase(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.toLowerCase().replace(/\s+/g, " ").trim();
  if (text.length < 4 || text.length > 60 || text.includes(",")) return null;
  const parts = text.split(" + ").map((p) => p.trim());
  if (parts.length > 3 || parts.some((p) => p.length < 3)) return null;
  // An address, email, domain or long number belongs to one case.
  if (/\d{1,3}(?:\.\d{1,3}){2}|@|\.(?:com|net|org|th|io)\b|\d{6}/.test(text)) return null;
  return text;
}

export function readLesson(answer: string): Lesson | null {
  try {
    const raw = JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1)) as Record<string, unknown>;
    const lines = (value: unknown) =>
      (Array.isArray(value) ? value : [])
        .filter((v): v is string => typeof v === "string" && v.trim() !== "")
        .slice(0, 12)
        .map((v) => v.trim().slice(0, 600));
    const phrases = lines(raw.phrases).map(cleanPhrase).filter((p): p is string => p !== null);
    const lesson = { attacks: lines(raw.attacks), normals: lines(raw.normals), phrases: [...new Set(phrases)] };
    // Without harmless examples there is no way to tell a phrase is too broad.
    return lesson.attacks.length && lesson.normals.length >= 3 ? lesson : null;
  } catch {
    return null;
  }
}

const finds = (log: string, id: string, learned: Phrase[]) =>
  assess(log, [], learned).findings.some((f) => f.scenario.id === id);

/** Whether the training exam still gets the same answers with a phrase added. */
function disturbs(learned: Phrase[]): boolean {
  return training.cases.some((c) => {
    const a = assess(c.log.join("\n"), [], learned);
    const saw = a.findings.map((f) => f.scenario.id).sort((x, y) => x.localeCompare(y));
    const should = [...(c.expect.scenarios as string[])].sort((x, y) => x.localeCompare(y));
    return a.verdict !== c.expect.verdict || a.severity !== c.expect.severity || saw.join() !== should.join();
  });
}

/**
 * Keep a phrase only if it catches an example the AI misses today, matches no
 * harmless example, and changes no answer in the training exam.
 */
export function judge(scenario: string, lesson: Lesson, learned: Phrase[]): Judged {
  const kept: string[] = [];
  const withPhrase = (find: string): Phrase[] => [
    ...learned,
    ...[...kept, find].map((f) => ({ id: f, scenario, find: f })),
  ];
  for (const phrase of lesson.phrases) {
    const now = kept.length ? withPhrase(kept[0]) : learned;
    const next = withPhrase(phrase);
    const helps = lesson.attacks.some((a) => !finds(a, scenario, now) && finds(a, scenario, next));
    const harms = lesson.normals.some((n) => !finds(n, scenario, now) && finds(n, scenario, next));
    if (helps && !harms && !disturbs(next)) kept.push(phrase);
  }
  return { learned: kept, rejected: lesson.phrases.length - kept.length };
}

export const scenarioById = (id: unknown) => SCENARIOS.find((s) => s.id === id);
