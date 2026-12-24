/**
 * Exploited vulnerabilities (CISA KEV) and attack techniques (MITRE ATT&CK),
 * kept in git and searched in the browser, so asking about one sends nothing.
 * Refresh both with scripts/update-vulns.mjs.
 */
import attack from "@/note-ai/attack.json";
import kev from "@/note-ai/kev.json";
import type { Bilingual } from "./engine";

export interface Exploited {
  id: string;
  vendor: string;
  product: string;
  kind: string;
  added: string;
  ransomware: boolean;
}
export const KEV_DATE = kev.released;
export const EXPLOITED: Exploited[] = (kev.rows as [string, string, string, string, string, number][]).map(
  ([id, vendor, product, kind, added, ransomware]) => ({ id, vendor, product, kind, added, ransomware: ransomware === 1 }),
);
const BY_ID = new Map(EXPLOITED.map((v) => [v.id, v]));

const CVE = /\bcve-(?:19|20)\d{2}-\d{4,7}\b/gi;
const CVES_MAX = 10;
/** The CVE numbers written in a text, each once. */
export const cvesIn = (text: string): string[] =>
  [...new Set((text.match(CVE) ?? []).map((id) => id.toUpperCase()))].slice(0, CVES_MAX);

const nameOf = (v: Exploited) => (v.vendor === v.product ? v.product : `${v.vendor} ${v.product}`);

/** One line on a CVE: what it is, and whether it is known to be used. */
export function cveFact(id: string): Bilingual {
  const v = BY_ID.get(id);
  if (!v) {
    return {
      th: `${id}: ไม่อยู่ในรายการช่องโหว่ที่ถูกใช้โจมตีจริงของ CISA (${KEV_DATE}) ซึ่งไม่ได้แปลว่าปลอดภัย`,
      en: `${id}: not on CISA's list of exploited vulnerabilities (${KEV_DATE}), which does not mean it is safe`,
    };
  }
  return {
    th: `${id}: ${nameOf(v)}, ${v.kind} มีการใช้โจมตีจริงแล้ว (CISA KEV ${v.added})${v.ransomware ? " และเคยถูกใช้ในแรนซัมแวร์" : ""}`,
    en: `${id}: ${nameOf(v)}, ${v.kind}. Exploited in real attacks (CISA KEV ${v.added})${v.ransomware ? ", including by ransomware" : ""}`,
  };
}

interface Found {
  id: string;
  title: Bilingual;
  text: Bilingual;
}
const DO: Bilingual = {
  th: "สิ่งที่ควรทำ\n1. ตรวจว่ามีผลิตภัณฑ์นี้และเวอร์ชันใด\n2. ติดตั้งแพตช์ตามประกาศของผู้ผลิต ถ้าทำไม่ได้ให้ปิดการเข้าถึงจากอินเทอร์เน็ต\n3. ค้น log ย้อนหลัง เพราะอาจถูกใช้ก่อนแพตช์",
  en: "What to do\n1. Check whether you run this product, and which version\n2. Patch as the vendor says, or cut internet access to it if you cannot\n3. Search older logs, since it may have been used before the patch",
};

function aboutCve(id: string): Found {
  const fact = cveFact(id);
  const link = `https://nvd.nist.gov/vuln/detail/${id}`;
  return {
    id,
    title: { th: id, en: id },
    text: { th: `${fact.th}\n\n${DO.th}\n\nรายละเอียด: ${link}`, en: `${fact.en}\n\n${DO.en}\n\nDetails: ${link}` },
  };
}

export const TACTICS: Record<string, string> = {
  reconnaissance: "สำรวจเป้าหมาย",
  "resource-development": "เตรียมเครื่องมือ",
  "initial-access": "เข้าถึงระบบ",
  execution: "รันโค้ด",
  persistence: "ฝังตัว",
  "privilege-escalation": "ยกระดับสิทธิ์",
  stealth: "ซ่อนตัว",
  evasion: "หลบเลี่ยง",
  "defense-impairment": "ทำลายการป้องกัน",
  "credential-access": "ขโมยรหัส",
  discovery: "สำรวจภายใน",
  "lateral-movement": "ขยายวง",
  collection: "รวบรวมข้อมูล",
  "command-and-control": "สั่งการจากภายนอก",
  exfiltration: "นำข้อมูลออก",
  impact: "สร้างความเสียหาย",
  "inhibit-response-function": "ขัดขวางระบบความปลอดภัยของโรงงาน",
  "impair-process-control": "รบกวนการควบคุมกระบวนการผลิต",
};
export const TECHNIQUES = new Map(
  (attack.rows as [string, string, string][]).map(([id, name, tactics]) => [id, { id, name, tactics: tactics.split(",") }]),
);
const TECHNIQUE = /\bt[01]\d{3}(?:\.\d{3})?\b/gi;

function aboutTechnique(id: string): Found[] {
  const t = TECHNIQUES.get(id);
  if (!t) return [];
  const parent = id.includes(".") ? TECHNIQUES.get(id.split(".")[0]) : undefined;
  const name = `${id} ${parent ? `${parent.name}: ` : ""}${t.name}`;
  const subs = [...TECHNIQUES.values()].filter((x) => x.id.startsWith(`${id}.`)).map((s) => `\n- ${s.id} ${s.name}`).join("");
  const link = `https://attack.mitre.org/techniques/${id.replace(".", "/")}/`;
  const thai = t.tactics.map((x) => `${TACTICS[x]} (${x})`).join(", ");
  return [{
    id,
    title: { th: name, en: name },
    text: {
      th: `เทคนิคใน MITRE ATT&CK ${attack.version} อยู่ในขั้น: ${thai}${subs && `\n\nเทคนิคย่อย${subs}`}\n\nรายละเอียด การตรวจจับ และการป้องกัน: ${link}`,
      en: `A technique in MITRE ATT&CK ${attack.version}, in the stage: ${t.tactics.join(", ")}${subs && `\n\nSub-techniques${subs}`}\n\nDetails, detection and mitigation: ${link}`,
    },
  }];
}

const ABOUT_HOLES = /ช่องโหว่|แพตช์|\b(?:cves?|vulnerabilit(?:y|ies)|exploit(?:s|ed)?|kev|patch(?:es)?)\b/i;
const LATEST = /ล่าสุด|ใหม่|\b(?:latest|newest|recent)\b/i;
const LISTED = 5;
/** Product names that are also ordinary words, so a question rarely means them. */
const ORDINARY = new Set([
  "auditor", "backup", "client", "client view", "command center", "compact", "configuration manager",
  "controllers", "core", "daemon", "desktop", "device management", "director", "docs", "edge", "email security gateway",
  "email server", "enterprise", "file manager plugin", "firewall", "forms", "framework", "frontend", "graphics component",
  "helpdesk", "kernel", "live update", "media server", "meta", "mobile devices", "nice", "page builder", "partner center",
  "platform", "progress", "project", "publisher", "reader", "remote support", "routers", "runtime", "secure email gateway",
  "security gateway", "sense", "server", "software center", "streaming service", "task scheduler", "tools", "viewer",
  "web appliance", "web server", "webmail", "word", "workspace",
]);
const NAMES = [...new Set(EXPLOITED.flatMap((v) => [v.product, v.vendor]))]
  .filter((n) => n.length > 2 && !/^multiple/i.test(n) && !ORDINARY.has(n.toLowerCase()))
  .sort((a, b) => b.length - a.length);

/** Whether a name stands in the text as whole words. */
function names(text: string, name: string): boolean {
  const at = text.indexOf(name.toLowerCase());
  const letter = (c: string | undefined) => c !== undefined && /[a-z0-9]/.test(c);
  return at >= 0 && !letter(text[at - 1]) && !letter(text[at + name.length]);
}

/** Exploited holes in the product or by the maker the question names. */
function aboutProduct(question: string): Found[] {
  if (!ABOUT_HOLES.test(question)) return [];
  const asked = question.toLowerCase();
  const name = NAMES.find((n) => names(asked, n));
  if (!name && !LATEST.test(question)) return [];
  const list = name ? EXPLOITED.filter((v) => v.product === name || v.vendor === name) : EXPLOITED;
  const rows = list.slice(0, LISTED).map((v) => `- ${v.id} (${v.added}) ${nameOf(v)}: ${v.kind}${v.ransomware ? " [ransomware]" : ""}`).join("\n");
  const about = name ?? "CISA KEV";
  return [{
    id: `kev-${about}`,
    title: { th: `ช่องโหว่ที่ถูกใช้โจมตีจริง: ${about}`, en: `Exploited vulnerabilities: ${about}` },
    text: {
      th: `มี ${list.length} รายการใน CISA KEV (ข้อมูลวันที่ ${KEV_DATE}) ล่าสุดคือ\n${rows}\n\n${DO.th}`,
      en: `${list.length} on CISA KEV (as of ${KEV_DATE}). The latest are\n${rows}\n\n${DO.en}`,
    },
  }];
}

/** What a question asks about by number, or by the name of a product. */
export function lookUp(question: string): Found[] {
  const ids = [...new Set((question.match(TECHNIQUE) ?? []).map((t) => t.toUpperCase()))];
  const direct = [...cvesIn(question).map(aboutCve), ...ids.flatMap(aboutTechnique)];
  return direct.length > 0 ? direct.slice(0, 2) : aboutProduct(question);
}
