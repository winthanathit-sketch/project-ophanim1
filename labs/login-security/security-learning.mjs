import { pathToFileURL } from "node:url";

// Fixed examples authored for this lab. Never train on website input or live logs.
const examples = {
  "rate-window": [
    "window boundary login attempts accepted",
    "rolling window boundary authentication requests accepted",
    "fixed window boundary login throttling bypass",
  ],
  "early-limit": [
    "pending request body admission limit missing",
    "incomplete request body consumes resources before admission",
    "slow request body admission limit applied late",
  ],
  csrf: [
    "cross origin request rejected",
    "foreign origin csrf token rejected",
    "cross origin form csrf protection",
  ],
  rotation: [
    "session rotation invalidates old token",
    "previous session token remains valid after rotation",
    "session rotation prevents fixation",
  ],
  expiry: [
    "idle timeout expires session",
    "session expiration rejects expired token",
    "absolute timeout session expiration",
  ],
  reflection: [
    "untrusted input reflection in response",
    "response output encoding prevents input reflection",
    "reflected input marker absent from response",
  ],
};
const locations = {
  "rate-window": "server.mjs: login rolling window",
  "early-limit": "server.mjs: request admission before readForm",
  csrf: "server.mjs: origin and logout CSRF validation",
  rotation: "server.mjs: session replacement after login",
  expiry: "server.mjs: sessionFor",
  reflection: "server.mjs: login response rendering",
};
const holdout = [
  ["rate-window", "login attempts accepted across window boundary"],
  ["early-limit", "incomplete request body bypassed admission limit"],
  ["csrf", "cross origin form request rejected"],
  ["rotation", "old token invalidated by session rotation"],
  ["expiry", "expired token rejected by session expiration"],
  ["reflection", "input reflection absent from response"],
];
function grams(text) {
  const words = text.toLowerCase().match(/[a-z]+/g) || [];
  return new Set(words.slice(1).map((word, i) => words[i] + " " + word));
}
export function classify(signal) {
  const terms = grams(signal);
  const scores = Object.entries(examples).map(([id, lines]) => {
    const own = lines.map(grams);
    const matches = [...terms].filter((term) => own.some((g) => g.has(term)));
    return { id, score: matches.length, matches };
  }).sort((a, b) => b.score - a.score);
  if (!scores[0].score || scores[0].score === scores[1].score) return null;
  const best = scores[0];
  return { label: best.id, score: best.score, matched: best.matches, location: locations[best.id] };
}
export function evaluateSecurityLearner() {
  const results = holdout.map(([expected, signal]) => ({ expected, predicted: classify(signal)?.label ?? null }));
  return { correct: results.filter((r) => r.expected === r.predicted).length, total: results.length, results };
}
if (typeof process !== "undefined" && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(evaluateSecurityLearner(), null, 2));
}
