/**
 * Hides internal data in the browser, before anything is sent to the server or
 * to an AI provider, and puts the real values back in the finished note.
 *
 * Secrets are different: they are removed for good, because no note needs one.
 * Only the listed shapes are found, so the page also takes a list of words
 * (company and server names) to hide.
 */
import { isThaiId, passesLuhn } from "./text";

// Every repeat below has a limit. Without one, a long run of ordinary
// characters is rescanned from each position, and a pasted text could tie up
// the server.
const SECRET_RE =
  /\b((?:[\w-]{0,40}?(?:password|passwd|secret|token|api[_-]?key))|pwd|authorization)(["']?\s*[=:]\s*)("[^"\n]*"|'[^'\n]*'|(?:Bearer |Basic )?[^\s,;&]+)/gi;
const EMAIL_RE = /(?<![\w.+-])[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,8}/g;
const PRIVATE_IP_RE =
  /(?<![\d.])(?:10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})(?!\d|\.\d)/g;
const USER_RE =
  /\b(?:user(?:_?name|_?id)?|account(?:_?name)?|login|uid|suser|duser)["']?\s*[=:]\s*["']?([A-Za-z0-9][\w.\\$-]{2,63})/gi;
const NOT_A_USER =
  /^(?:MASKED_.*|\d+|admin|administrator|root|guest|system|anonymous|failed|success|unknown|none|null)$/i;
/** A payment card: 13 to 19 digits, plain or in groups. */
const CARD_RE = /(?<![\d.-])[3-6]\d{3}(?:[ -]?\d{4}){2}[ -]?\d{1,7}(?![\d.-])/g;
/** A Thai national ID, written in groups or named as one. */
const THAI_ID_RE = /(?<![\d-])\d-\d{4}-\d{5}-\d{2}-\d(?![\d-])/g;
const NAMED_ID_RE = /((?:บัตรประชาชน|เลขประจำตัว|citizen[ _-]?id|national[ _-]?id|id[ _-]?card)[^\d\n]{0,20})(\d{13})(?!\d)/gi;
const TOKEN_RE = /MASKED_[A-Z_]+_\d+/g;

export function redactSecrets(text: string): string {
  return text
    .replace(SECRET_RE, "$1$2[REDACTED]")
    .replace(THAI_ID_RE, (id) => (isThaiId(id.replaceAll("-", "")) ? "[THAI_ID]" : id))
    .replace(NAMED_ID_RE, (all, name: string, id: string) => (isThaiId(id) ? `${name}[THAI_ID]` : all))
    .replace(CARD_RE, (card) => (passesLuhn(card.replaceAll(/[ -]/g, "")) ? "[CARD]" : card));
}

function literal(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

/** The value as a whole word. Thai has no word breaks, so it matches anywhere. */
function wordRe(value: string): RegExp {
  const body = literal(value);
  return /^[\x20-\x7e]+$/.test(value)
    ? new RegExp(`(?<![A-Za-z0-9_])${body}(?![A-Za-z0-9_])`, "gi")
    : new RegExp(body, "gi");
}

const longestFirst = (a: string, b: string) => b.length - a.length;

export interface Masker {
  hide(text: string): string;
  show(text: string): string;
}

/** One masker per note: the same value always gets the same placeholder. */
export function createMasker(words = ""): Masker {
  const placeholders = new Map<string, string>();
  const values = new Map<string, string>();
  const counts = new Map<string, number>();
  const users = new Set<string>();
  const names = words
    .split(/[,\n]/)
    .map((w) => w.trim())
    .filter((w) => w.length > 1)
    .sort(longestFirst);

  const tag = (kind: string, value: string): string => {
    const id = `${kind}:${value.toLowerCase()}`;
    const known = placeholders.get(id);
    if (known) return known;
    const n = (counts.get(kind) ?? 0) + 1;
    counts.set(kind, n);
    const placeholder = `MASKED_${kind}_${n}`;
    placeholders.set(id, placeholder);
    values.set(placeholder, value);
    return placeholder;
  };

  return {
    hide(text) {
      let out = redactSecrets(text);
      for (const name of names) {
        out = out.replace(wordRe(name), (m) => tag("NAME", m));
      }
      out = out.replace(EMAIL_RE, (m) => tag("EMAIL", m));
      out = out.replace(PRIVATE_IP_RE, (m) => tag("INTERNAL_IP", m));
      for (const m of out.matchAll(USER_RE)) {
        if (!NOT_A_USER.test(m[1])) users.add(m[1]);
      }
      for (const user of [...users].sort(longestFirst)) {
        out = out.replace(wordRe(user), (m) => tag("USER", m));
      }
      return out;
    },
    show: (text) => text.replace(TOKEN_RE, (m) => values.get(m) ?? m),
  };
}
