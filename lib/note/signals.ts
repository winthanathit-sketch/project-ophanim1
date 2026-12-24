/**
 * What the numbers in a log show when no phrase does: failures in a burst,
 * calls home on a beat, random-looking DNS names, one upload far above the rest,
 * and domains spelt like a known brand. Each returns the scenario it points to
 * and the measurement, which goes in the note as evidence.
 */
import type { Bilingual } from "./engine";
import type { LogEvent } from "./parse";
import { editDistance, entropy, median } from "./text";

export interface Signal {
  scenario: string;
  events: LogEvent[];
  fact: Bilingual;
}

export function timeOf(event: LogEvent): number | null {
  const at = event.time ? Date.parse(event.time) : Number.NaN;
  return Number.isNaN(at) ? null : at;
}

const MINUTE = 60_000;

/** Sliding window: the most events that fall inside any stretch of time. With
 *  a time missing, all of them count, since nothing says they were apart. */
export function mostWithin(events: LogEvent[], span: number): number {
  const times = events.map(timeOf);
  if (times.some((t) => t === null)) return events.length;
  const sorted = (times as number[]).sort((a, b) => a - b);
  let most = 0;
  let start = 0;
  for (let end = 0; end < sorted.length; end++) {
    while (sorted[end] - sorted[start] > span) start++;
    most = Math.max(most, end - start + 1);
  }
  return most;
}

function groupBy(events: LogEvent[], key: (e: LogEvent) => string | undefined): Map<string, LogEvent[]> {
  const groups = new Map<string, LogEvent[]>();
  for (const event of events) {
    const k = key(event);
    if (k) groups.set(k, [...(groups.get(k) ?? []), event]);
  }
  return groups;
}

const DST = /\b(?:dst(?:_?ip)?|dest(?:ination)?(?:_?ip)?|to)[=: ] ?"?((?:\d{1,3}\.){3}\d{1,3}|(?:[\w-]{1,63}\.){1,8}[a-z]{2,24})\b/i;
const PRIVATE = /^(?:10\.|127\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/;
/** Things that rightly run on a beat. */
const SCHEDULED = /\b(?:ntp|heartbeat|health|monitor(?:ing)?|update|telemetry|keepalive|backup|sync)\b/i;
const BEATS = 6;
const STEADY = 0.12;

/** Beaconing: calls from one source to one outside address at an even beat,
 *  measured by how far the gaps stray from their mean. */
export function beacons(events: LogEvent[]): Signal[] {
  const pairs = groupBy(events, (e) => {
    const to = DST.exec(e.text)?.[1];
    return e.src && to && !PRIVATE.test(to) && !e.auth && !SCHEDULED.test(e.text) ? `${e.src} ${to}` : undefined;
  });
  return [...pairs].flatMap(([pair, list]): Signal[] => {
    const times = list.map(timeOf).filter((t): t is number => t !== null).sort((a, b) => a - b);
    if (times.length < BEATS || times.length < list.length) return [];
    const gaps = times.slice(1).map((t, i) => t - times[i]);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    if (mean < 5000) return [];
    const spread = Math.sqrt(gaps.reduce((sum, g) => sum + (g - mean) ** 2, 0) / gaps.length) / mean;
    if (spread > STEADY) return [];
    const [src, to] = pair.split(" ");
    const [every, stray] = [Math.round(mean / 1000), Math.round(spread * 100)];
    const shown = to.replaceAll(".", "[.]");
    return [{
      scenario: "c2",
      events: list,
      fact: {
        th: `${src} ติดต่อ ${shown} ${times.length} ครั้ง ทุก ${every} วินาที คลาดเคลื่อน ${stray}% ซึ่งสม่ำเสมอแบบเครื่องทำ`,
        en: `${src} contacted ${shown} ${times.length} times, every ${every} seconds, varying ${stray}%: as even as a machine`,
      },
    }];
  });
}

const QUERY = /\b(?:query|qname|dns)\b/i;
const NAME = /(?<![\w.-])([a-z0-9-]{24,63})\.((?:[a-z0-9-]{1,63}\.){1,4}[a-z]{2,24})\b/i;
const RANDOM_NAMES = 5;
const RANDOM_BITS = 3.5;
/** Names made of words score nearly as high, but hold few digits. */
const RANDOM_DIGITS = 3;
const looksRandom = (name: string) => entropy(name) >= RANDOM_BITS && name.replace(/\D/g, "").length >= RANDOM_DIGITS;

/** Many long, random-looking names under one domain: data hidden in DNS. */
export function randomNames(events: LogEvent[]): Signal[] {
  const parents = groupBy(events, (e) => {
    const m = QUERY.test(e.text) ? NAME.exec(e.text) : null;
    return m && looksRandom(m[1].toLowerCase()) ? m[2].toLowerCase() : undefined;
  });
  return [...parents].flatMap(([parent, list]): Signal[] => {
    const names = [...new Set(list.map((e) => NAME.exec(e.text)![1].toLowerCase()))];
    if (names.length < RANDOM_NAMES) return [];
    const bits = median(names.map(entropy)).toFixed(1);
    const shown = parent.replaceAll(".", "[.]");
    return [{
      scenario: "dns-tunnel",
      events: list,
      fact: {
        th: `พบชื่อยาวแบบสุ่ม ${names.length} ชื่อใต้ ${shown} (entropy ${bits} บิตต่อตัวอักษร)`,
        en: `${names.length} long random-looking names under ${shown} (entropy ${bits} bits a letter)`,
      },
    }];
  });
}

const SIZE = /\b(\d{1,9}(?:\.\d{1,3})?) ?(KB|MB|GB|TB)\b/i;
const OUTWARD = /\b(?:upload(?:ed)?|sent|outbound|egress|transferred out)\b/i;
const UNIT: Record<string, number> = { KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12 };
const SAMPLES = 6;
const FAR = 8;

/** One upload far above the rest, by median and MAD. Unlike an average, those
 *  are not dragged up by the very upload being looked for. */
export function oddUploads(events: LogEvent[]): Signal[] {
  const uploads = events.flatMap((event) => {
    const m = OUTWARD.test(event.text) ? SIZE.exec(event.text) : null;
    return m ? [{ event, size: Number(m[1]) * UNIT[m[2].toUpperCase()] }] : [];
  });
  if (uploads.length < SAMPLES) return [];
  const usual = median(uploads.map((u) => u.size));
  const spread = Math.max(1.4826 * median(uploads.map((u) => Math.abs(u.size - usual))), usual * 0.1);
  const odd = uploads.filter((u) => u.size >= 1e9 && (u.size - usual) / spread > FAR);
  if (odd.length === 0) return [];
  const [most, mid] = [Math.max(...odd.map((u) => u.size)) / 1e9, usual / 1e6].map((n) => Number(n.toFixed(1)));
  return [{
    scenario: "exfiltration",
    events: odd.map((u) => u.event),
    fact: {
      th: `มีการส่งข้อมูลออกสูงสุด ${most} GB ขณะที่ค่ากลางของ ${uploads.length} รายการคือ ${mid} MB`,
      en: `The largest upload was ${most} GB, while the middle of ${uploads.length} uploads is ${mid} MB`,
    },
  }];
}

const BRANDS = ["microsoft", "google", "paypal", "facebook", "amazon", "netflix", "instagram", "linkedin", "office365", "dropbox", "github", "kasikornbank", "krungthai", "bangkokbank"];
/** Real names that happen to be one letter from a brand. */
const REAL = new Set(["paypay"]);
const DOMAIN = /(?<![\w.-])(?:[a-z0-9-]{1,63}\.){1,6}[a-z]{2,24}(?![\w.-])/gi;
const LOOKS: [RegExp, string][] = [[/rn/g, "m"], [/vv/g, "w"], [/0/g, "o"], [/[1!]/g, "l"], [/3/g, "e"], [/5/g, "s"]];

/** The brand a domain is spelt to look like, or null. */
export function lookalikeOf(domain: string): string | null {
  for (const part of domain.toLowerCase().split(".").slice(0, -1).flatMap((l) => l.split("-"))) {
    if (part.length < 5 || BRANDS.includes(part) || REAL.has(part)) continue;
    const plain = LOOKS.reduce((text, [from, to]) => text.replace(from, to), part);
    const brand = BRANDS.find((b) => plain === b || editDistance(part, b, 1) <= 1);
    if (brand) return brand;
  }
  return null;
}

export function lookalikes(events: LogEvent[]): Signal[] {
  const found = new Map<string, { brand: string; events: LogEvent[] }>();
  for (const event of events) {
    for (const domain of event.raw.match(DOMAIN) ?? []) {
      const brand = lookalikeOf(domain);
      if (brand) found.set(domain, { brand, events: [...(found.get(domain)?.events ?? []), event] });
    }
  }
  return [...found].map(([domain, f]) => {
    const shown = domain.replaceAll(".", "[.]");
    return { scenario: "phishing", events: f.events, fact: { th: `โดเมน ${shown} สะกดคล้าย ${f.brand}`, en: `The domain ${shown} is spelt like ${f.brand}` } };
  });
}

export const findSignals = (events: LogEvent[]): Signal[] =>
  [beacons, randomNames, oddUploads, lookalikes].flatMap((look) => look(events));

const BURST = 30 * MINUTE;
const SLOW_TOTAL = 10;
/** Whether failed logins look like guessing: three close together, or ten in
 *  all. Three mistakes spread over a day are just a person. */
export const looksGuessed = (failures: LogEvent[], burst: number): boolean =>
  mostWithin(failures, BURST) >= burst || failures.length >= SLOW_TOTAL;
