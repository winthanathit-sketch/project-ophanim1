/** Lays an assessment out as the ten-part note, in one language at a time. */
import type { Chain } from "./chain";
import type { Assessment, AuthFact, Bilingual, Confidence, Finding, NoteMeta, Verdict } from "./engine";
import { STAGES } from "./chain";
import { redactSecrets } from "./mask";
import type { LogEvent } from "./parse";
import { cveFact } from "./vulns";

type Lang = keyof Bilingual;

const TIMELINE_MAX = 15;
const LINE_MAX = 180;

const LABELS = {
  th: ["วันเวลา (UTC+7)", "ผู้วิเคราะห์", "สรุป (BLUF)", "ผลตัดสิน", "ความมั่นใจ", "สิ่งที่ได้รับผล", "Timeline", "หลักฐาน (Fact)", "วิเคราะห์ + MITRE ATT&CK", "IOC", "ดำเนินการแล้ว", "ต้องทำต่อ (งาน – ผู้รับผิดชอบ – กำหนดเสร็จ)", "สิ่งที่ยังไม่รู้"],
  en: ["Date/Time (UTC+7)", "Analyst", "Summary (BLUF)", "Verdict", "Confidence", "Affected assets", "Timeline", "Evidence (Facts)", "Analysis + MITRE ATT&CK", "IOCs", "Actions taken", "Next steps (task – owner – deadline)", "Unknowns"],
} as const;
const NONE: Bilingual = { th: "ไม่ระบุ", en: "Not specified" };

const VERDICT: Record<Verdict, Bilingual> = {
  TP: { th: "True Positive", en: "True Positive" },
  BTP: { th: "Benign True Positive", en: "Benign True Positive" },
  FP: { th: "False Positive", en: "False Positive" },
  UNDETERMINED: { th: "ยังสรุปไม่ได้", en: "Undetermined" },
};
const LEVEL: Record<Confidence, Bilingual> = {
  High: { th: "สูง", en: "High" },
  Medium: { th: "กลาง", en: "Medium" },
  Low: { th: "ต่ำ", en: "Low" },
};
const OUTCOME: Record<Finding["outcome"], Bilingual> = {
  succeeded: { th: "มีหลักฐานว่าสำเร็จ", en: "evidence that it worked" },
  stopped: { th: "ถูกหยุดหรือไม่สำเร็จ", en: "stopped or failed" },
  unclear: { th: "ยังไม่รู้ผล", en: "outcome unknown" },
};

export const defang = (text: string) =>
  text.replace(/^http/i, "hxxp").replaceAll(".", "[.]");
const clip = (text: string) => {
  const safe = redactSecrets(text);
  return safe.length > LINE_MAX ? `${safe.slice(0, LINE_MAX)}…` : safe;
};
const list = (items: string[], empty: string) =>
  items.length > 0 ? `\n${items.map((i) => `- ${i}`).join("\n")}` : ` ${empty}`;

function reason(a: Assessment, lang: Lang): { severity: string; confidence: string } {
  const pick = (th: string, en: string) => (lang === "th" ? th : en);
  if (a.findings.length === 0) {
    const text = pick("ไม่พบรูปแบบการโจมตีที่รู้จักในข้อมูลที่ให้มา", "no known attack pattern in the data given");
    return { severity: text, confidence: text };
  }
  if (a.verdict === "FP") {
    const text = pick("ข้อมูลระบุว่าเป็นการแจ้งเตือนผิด", "the data says the alert was wrong");
    return { severity: text, confidence: text };
  }
  if (a.verdict === "BTP") {
    const text = pick("ข้อมูลระบุว่าได้รับอนุญาต ควรยืนยันกับผู้อนุมัติ", "the data says it was authorised; confirm with the approver");
    return { severity: text, confidence: text };
  }
  const main = a.findings[0];
  if (a.chain && main.outcome !== "succeeded" && !a.rules.some((r) => r.severity)) {
    const text = pick(`พบ ${a.chain.stages.length} ขั้นของการโจมตีที่เกี่ยวข้องกัน`, `${a.chain.stages.length} related stages of an attack`);
    return { severity: text, confidence: text };
  }
  const byRule = a.rules.some((r) => r.severity);
  const confidence = a.parsed.statements.confirmed
    ? pick("มีผู้ยืนยันเหตุการณ์", "a person confirmed the event")
    : `${pick("จาก log เท่านั้น", "from logs only")}, ${OUTCOME[main.outcome][lang]}`;
  return {
    severity: byRule
      ? pick("ตามกฎของทีม", "set by a team rule")
      : `${main.scenario.name[lang]}: ${OUTCOME[main.outcome][lang]}`,
    confidence,
  };
}

function summary(a: Assessment, lang: Lang): string {
  if (a.findings.length === 0) {
    return lang === "th"
      ? "ยังไม่พบรูปแบบการโจมตีที่รู้จัก ต้องให้นักวิเคราะห์ตรวจเอง"
      : "No known attack pattern was found. An analyst must review this by hand";
  }
  const names = a.findings.slice(0, 2).map((f) => f.scenario.name[lang]);
  const target = [...a.parsed.users.slice(0, 2), ...a.parsed.hosts.slice(0, 2)].join(", ");
  const result = OUTCOME[a.findings[0].outcome][lang];
  return lang === "th"
    ? `พบ ${names.join(" และ ")}${target ? ` เกี่ยวข้องกับ ${target}` : ""} ผล: ${result}`
    : `Found ${names.join(" and ")}${target ? ` involving ${target}` : ""}. Outcome: ${result}`;
}

/** Repeats of one line, apart from the time, become one entry with a count. */
function timeline(events: LogEvent[], lang: Lang): string[] {
  const groups: { first: LogEvent; last: LogEvent; n: number }[] = [];
  for (const event of events.filter((e) => e.time)) {
    const last = groups.at(-1);
    if (last?.first.text === event.text) {
      last.last = event;
      last.n++;
    } else {
      groups.push({ first: event, last: event, n: 1 });
    }
  }
  const shown = groups.slice(0, TIMELINE_MAX).map(({ first, last, n }) => {
    const span = n > 1 ? `${first.time} – ${last.time} (${n} ${lang === "th" ? "ครั้ง" : "times"})` : first.time;
    return `${span} – ${clip(first.text)}`;
  });
  const more = groups.length - shown.length;
  if (more > 0) shown.push(lang === "th" ? `อีก ${more} รายการใน log` : `${more} more in the log`);
  return shown;
}

function authLine(f: AuthFact, lang: Lang): string {
  const n = f.failures.length;
  const users = f.users.length;
  const from = f.failures[0].time ?? "";
  const to = f.failures[n - 1].time ?? "";
  const when = from ? ` (${from} – ${to})` : "";
  const text =
    lang === "th"
      ? `ล็อกอินล้มเหลว ${n} ครั้ง จาก ${f.source} กับ ${users} บัญชี${when}`
      : `${n} failed logins from ${f.source} against ${users} account(s)${when}`;
  if (!f.success) return text;
  return lang === "th"
    ? `${text} แล้วสำเร็จเมื่อ ${f.success.time ?? "ไม่ทราบเวลา"}`
    : `${text}, then one succeeded at ${f.success.time ?? "an unknown time"}`;
}

function evidence(a: Assessment, lang: Lang): string[] {
  const covered = new Set(a.auth.flatMap((f) => f.failures.map((e) => e.raw)));
  const lines = a.findings.flatMap((f) => f.lines).filter((l) => !covered.has(l));
  return [...a.auth.map((f) => authLine(f, lang)), ...a.signals.map((s) => s.fact[lang]), ...a.cves.map((id) => cveFact(id)[lang]), ...[...new Set(lines)].slice(0, 8).map(clip)];
}

/** The steps of one attack, in the order attacks usually run. */
function chainLine({ links, stages, findings, inOrder }: Chain, lang: Lang): string {
  const path = stages.map((s) => `${STAGES[s][lang]} (${findings.filter((f) => f.scenario.stage === s).map((f) => f.scenario.name[lang]).join(", ")})`).join(" → ");
  const link = links.join(", ");
  const order = inOrder ? { th: " เรียงตามเวลาจริง", en: ", in the order attacks run" }[lang] : "";
  return lang === "th"
    ? `เหตุการณ์เหล่านี้น่าจะเป็นการโจมตีเดียวกัน เพราะเชื่อมกันด้วย ${link} และครอบคลุม ${stages.length} ขั้น${order}: ${path}`
    : `These events read as one attack: they are joined by ${link} and cover ${stages.length} stages${order}: ${path}`;
}

function analysis(a: Assessment, lang: Lang): string[] {
  const out = a.findings.slice(0, 5).map(({ scenario: s }) => {
    const ids = s.techniques.map((t) => `${t.id} ${t.name}`).join(", ");
    return `${s.analysis[lang]} (${ids})`;
  });
  if (a.chain) out.unshift(chainLine(a.chain, lang));
  return [...out, ...a.rules.map((r) => r[lang]).filter(Boolean)];
}

function unknowns(a: Assessment, lang: Lang): string[] {
  const out = a.findings.slice(0, 4).flatMap((f) => f.scenario.unknowns.map((u) => u[lang]));
  if (a.cves.length > 0) {
    out.push(lang === "th" ? "ระบบปลายทางใช้เวอร์ชันที่มีช่องโหว่ตาม CVE นี้หรือไม่" : "Whether the target runs a version this CVE affects");
  }
  if (a.parsed.timezone === "unknown" && a.parsed.events.some((e) => e.time)) {
    out.push(lang === "th" ? "Timezone ของ log จึงแสดงเวลาตามต้นฉบับ" : "The log's timezone, so times are shown as written");
  }
  if (a.findings.length === 0) {
    out.push(lang === "th" ? "ชื่อ alert และ log ช่วงก่อนและหลังเหตุการณ์" : "The alert name, and logs from before and after the event");
  }
  return [...new Set(out)];
}

export function renderNote(a: Assessment, meta: NoteMeta, lang: Lang): string {
  const l = LABELS[lang];
  const none = NONE[lang];
  const why = reason(a, lang);
  const now = meta.now.toLocaleString("en-GB", { timeZone: "Asia/Bangkok", dateStyle: "short", timeStyle: "short" });
  const quiet = a.verdict === "FP" || a.verdict === "BTP";
  const confirmStep = lang === "th" ? "เก็บหลักฐานการยืนยันไว้กับเคส แล้วปรับกฎแจ้งเตือน" : "File the confirmation with the case, then tune the alert rule";
  const steps = quiet ? [confirmStep] : [...new Set(a.findings.slice(0, 3).flatMap((f) => f.scenario.steps.map((s) => s[lang])))].slice(0, 7);
  const assets = [...a.parsed.hosts, ...a.parsed.users, ...a.parsed.internalIps].slice(0, 12).join(", ");
  return `[ANALYST NOTE]
Case ID / Alert : ${[meta.caseId, a.parsed.alert].filter(Boolean).join(" / ") || none}
${l[0]} : ${now}
${l[1]} : ${meta.analyst || none}

1. ${l[2]} : ${summary(a, lang)}
2. ${l[3]} : ${VERDICT[a.verdict][lang]}
   Severity : ${a.severity} – ${why.severity}
   ${l[4]} : ${LEVEL[a.confidence][lang]} – ${why.confidence}
3. ${l[5]} : ${assets || none}
4. ${l[6]} :${list(timeline(a.parsed.events, lang), none)}
5. ${l[7]} :${list(evidence(a, lang), none)}
6. ${l[8]} :${list(analysis(a, lang), none)}
7. ${l[9]} :${list(a.parsed.iocs.slice(0, 30).map(defang), lang === "th" ? "ไม่พบ" : "None found")}
8. ${l[10]} :${list(a.parsed.actions.map(clip), none)}
9. ${l[11]} :${list(steps.map((s) => `${s} – ${none} – ${none}`), none)}
10. ${l[12]} :${list(unknowns(a, lang), none)}`;
}
