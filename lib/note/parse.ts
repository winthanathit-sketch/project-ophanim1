/** Reads a pasted alert or log into events and the statements people added. */
/** "seen" is a device that reported something and let it through. */
export type LogOutcome = "ok" | "failed" | "stopped" | "seen";

export interface LogEvent {
  raw: string;
  /** The line without its time. */
  text: string;
  time?: string;
  source?: string;
  user?: string;
  src?: string;
  outcome?: LogOutcome;
  auth: boolean;
}

export interface ParsedLog {
  events: LogEvent[];
  statements: { confirmed: boolean; authorised: boolean; falseAlarm: boolean };
  actions: string[];
  alert: string;
  users: string[];
  hosts: string[];
  internalIps: string[];
  /** External addresses, domains, links and hashes, as written. */
  iocs: string[];
  timezone: "local" | "unknown";
}

const TIMES = [
  /\d{4}-\d\d-\d\d[T ]\d\d:\d\d(?::\d\d)?(?:[.,]\d{1,9})?(?:Z|[+-]\d\d:?\d\d)?/,
  /\d{1,2}\/(?:\d{1,2}|[A-Z][a-z]{2})\/\d{4}[: ]\d\d:\d\d(?::\d\d)?(?: [+-]\d{4})?/,
  /[A-Z][a-z]{2} {1,2}\d{1,2} \d\d:\d\d:\d\d/,
  /^\d\d:\d\d(?::\d\d)?/,
];
/** FortiGate and others split the time over fields, sometimes with a zone. */
const FIELD_TIME = /\bdate="?(\d{4}-\d\d-\d\d)"?,? time="?(\d\d:\d\d:\d\d)"?/;
const FIELD_ZONE = /\btz="?([+-]\d\d:?\d\d)/;
const ZONED = /^\d{4}.*(?:Z|[+-]\d\d:?\d\d)$/;
const LOCAL_ZONE = /utc ?\+ ?0?7|gmt ?\+ ?0?7|\+07:?00|เวลาไทย|asia\/bangkok/i;

const ACTION = /^\s*(?:actions?(?: taken)?|response|ดำเนินการ(?:แล้ว)?|สิ่งที่ทำ(?:ไป)?(?:แล้ว)?|ทำแล้ว)\s*[:：]\s*(.+)/i;
const DENIED = /\b(?:did not|didn't|denies|denied) (?:log|sign|make|do|recogni[sz]e|perform)|\bconfirmed (?:malicious|compromised?|incident|attack)|ยืนยันว่า(?:ไม่ได้|ถูกโจมตี|เป็นการโจมตี)/i;
const NOT_AUTHORISED = /\bun-?(?:authori[sz]ed|approved)|\bnot (?:been )?(?:authori[sz]ed|approved)|ไม่ได้รับอนุญาต|ไม่ได้อนุมัติ/gi;
const AUTHORISED = /\b(?:is|was|by) (?:an? |the |our )?(?:authori[sz]ed|approved)|\bauthori[sz]ed (?:vulnerability|scan|pen|test|security)|\bapproved (?:change|scan|test|pen)|change request approved|ได้รับอนุญาต|อนุมัติแล้ว/i;
const FALSE_ALARM = /\bfalse (?:positive|alarm)|แจ้งเตือนผิด/i;
const NOT_FALSE = /\bnot (?:a )?false (?:positive|alarm)|ไม่ใช่การแจ้งเตือนผิด/i;

const BLOCKED = /\b(?:block(?:ed)?|den(?:y|ied)|drop(?:ped)?|reject(?:ed)?|quarantined?|prevented|cleaned)\b|status=403|\baction="?(?:reset|clear_session|drop_session)|HTTP\/[\d.]+" 4\d\d\b|ถูกบล็อก|กักไฟล์/i;
const FAILED = /\b(?:fail(?:ed|ure)?|invalid (?:user|password)|incorrect|4625)\b|ไม่สำเร็จ|ล้มเหลว/i;
const WORKED = /\b(?:success(?:ful|fully)?|succeeded|accepted|allow(?:ed)?|permit(?:ted)?|4624)\b|สำเร็จ/i;
const SEEN = /\baction="?(?:detect(?:ed)?|alert|monitor(?:ed)?|pass(?:_session|through|ed)?)\b|\bstatus=2\d\d\b|HTTP\/[\d.]+" 2\d\d\b/i;
const AUTH = /\b(?:log[ -]?[io]n|logon|sign-?in|password|sshd?|auth(?:entication)?|4624|4625)\b|ล็อกอิน|เข้าสู่ระบบ/i;

const USER = /\b(?:user(?:name)?|account|suser|duser)[=:] ?"?([\w.\\@$-]+)|\bfor (?:invalid user )?([\w.-]+) from\b/i;
const SRC = /\b(?:src(?:_?ip)?|source(?:_?ip)?|ip|client(?:_?ip)?)[=:] ?"?(\d{1,3}(?:\.\d{1,3}){3})|\bfrom (\d{1,3}(?:\.\d{1,3}){3})/i;
const HOST = /\b(?:host(?:name)?|device|devname)[=:] ?"?([\w.-]+)/i;

function outcomeOf(text: string): LogOutcome | undefined {
  if (BLOCKED.test(text)) return "stopped";
  if (FAILED.test(text)) return "failed";
  if (WORKED.test(text)) return "ok";
  return SEEN.test(text) ? "seen" : undefined;
}

/** The time in a line: as written, to cut out, and in one standard form. */
function findTime(line: string): { written: string; time: string } {
  const fields = FIELD_TIME.exec(line);
  if (fields) {
    const zone = FIELD_ZONE.exec(line)?.[1] ?? "";
    return { written: fields[0], time: `${fields[1]} ${fields[2]}${zone}` };
  }
  for (const re of TIMES) {
    const m = re.exec(line);
    if (m) return { written: m[0], time: m[0] };
  }
  return { written: "", time: "" };
}

/** A zoned time moved to UTC+7, or the time as written. */
function toLocal(time: string): string {
  if (!ZONED.test(time)) return time;
  const at = Date.parse(time.replace(" ", "T").replace(",", "."));
  return Number.isNaN(at) ? time : new Date(at + 7 * 3_600_000).toISOString().slice(0, 19).replace("T", " ");
}

function readEvent(raw: string): LogEvent {
  const { written, time } = findTime(raw);
  const text = raw.replace(written, "").replace(/^[\s[\]-]+/, "").trim();
  const user = USER.exec(text);
  const src = SRC.exec(text);
  const lead = time ? /^[A-Za-z][\w.-]*(?![\w.=-])/.exec(text)?.[0] : undefined;
  return {
    raw,
    text,
    time: time ? toLocal(time) : undefined,
    source: HOST.exec(text)?.[1] ?? lead,
    user: user?.[1] ?? user?.[2],
    src: src?.[1] ?? src?.[2],
    outcome: outcomeOf(text),
    auth: AUTH.test(text),
  };
}

const PRIVATE_IP = /^(?:10\.|127\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/;
const IP = /(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g;
const URL_RE = /\b(?:https?|ldaps?|ftp):\/\/[^\s"'<>{}]+/gi;
const HASH = /\b(?:[a-f0-9]{64}|[a-f0-9]{40}|[a-f0-9]{32})\b/gi;
const DOMAIN = /(?<![\w@.-])(?:[a-z0-9-]+\.)+[a-z]{2,24}(?![\w.-])/gi;
/** File names look like domains; internal zones are not indicators. */
const NOT_DOMAIN = /\.(?:exe|dll|ps1|bat|cmd|vbs|js|php|asp|aspx|jsp|txt|log|csv|pdf|zip|rar|docx?|xlsx?|html?|json|xml|sys|tmp|local|internal|lan|corp|py|sh|iso|lnk)$/i;
/** Signature names such as SQL.Injection look like domains too. */
const SIGNATURE_FIELD = /\b(?:attack(?:name)?|threat(?:id|name)?|signature|virus)=(?:"[^"]*"|\S+)/gi;
const isSignatureName = (name: string) => /\.[A-Z][a-z]+$/.test(name);
const ALERT = /^\s*(?:alert|แจ้งเตือน)\s*(?:name)?\s*[:：]?\s*(.+)/i;

const unique = (list: (string | undefined)[]) => [...new Set(list.filter((v): v is string => Boolean(v)))];

function readIocs(lines: string[]): string[] {
  const text = lines.join("\n");
  const urls = text.match(URL_RE) ?? [];
  const rest = text.replace(URL_RE, " ");
  const ips = (rest.match(IP) ?? []).filter((ip) => !PRIVATE_IP.test(ip) && ip.split(".").every((n) => Number(n) < 256));
  const emails = (rest.match(/@(?:[\w-]+\.)+[a-z]{2,24}/gi) ?? []).map((m) => m.slice(1));
  const domains = (rest.replace(SIGNATURE_FIELD, " ").match(DOMAIN) ?? []).filter((d) => !NOT_DOMAIN.test(d) && !isSignatureName(d));
  return unique([...ips, ...domains, ...emails.filter((d) => !NOT_DOMAIN.test(d)), ...urls, ...(rest.match(HASH) ?? [])]);
}

export function parseLog(log: string): ParsedLog {
  const events: LogEvent[] = [];
  const actions: string[] = [];
  for (const line of log.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const action = ACTION.exec(line);
    if (action) actions.push(action[1]);
    else events.push(readEvent(line));
  }
  const spoken = log.replace(NOT_AUTHORISED, "");
  const times = events.map((e) => findTime(e.raw).time).filter(Boolean);
  const local = LOCAL_ZONE.test(log) || (times.length > 0 && times.every((t) => ZONED.test(t)));
  const raw = events.map((e) => e.raw);
  return {
    events,
    statements: {
      confirmed: DENIED.test(log),
      authorised: AUTHORISED.test(spoken),
      falseAlarm: FALSE_ALARM.test(log) && !NOT_FALSE.test(log),
    },
    actions,
    alert: raw.map((l) => ALERT.exec(l)?.[1]).find(Boolean) ?? "",
    users: unique(events.map((e) => e.user)),
    hosts: unique(events.map((e) => e.source)),
    internalIps: unique((raw.join("\n").match(IP) ?? []).filter((ip) => PRIVATE_IP.test(ip))),
    iocs: readIocs(raw),
    timezone: local ? "local" : "unknown",
  };
}
