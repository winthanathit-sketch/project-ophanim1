import { pathToFileURL } from "node:url";

// Fixed synthetic fixtures only. No HTTP request, user text or live logs enter training.
const training = [
  ["rate_limit", "gateway authentication rate limit exceeded"],
  ["rate_limit", "login authentication rate limit exceeded"],
  ["rate_limit", "portal authentication rate limit exceeded"],
  ["failed", "gateway authentication failed"],
  ["failed", "portal authentication failed"],
  ["failed", "login authentication failed"],
  ["success", "gateway authentication succeeded"],
  ["success", "portal authentication succeeded"],
  ["success", "login authentication succeeded"],
];
const holdout = [
  ["rate_limit", "service authentication rate limit exceeded"],
  ["failed", "service authentication failed"],
  ["success", "service authentication succeeded"],
];
const phrases = (line) => {
  const words = line.toLowerCase().match(/[a-z]+/g) || [];
  const result = new Set();
  for (let size = 2; size <= 4; size++) {
    for (let i = 0; i + size <= words.length; i++) result.add(words.slice(i, i + size).join(" "));
  }
  return result;
};
export function learn() {
  const rows = training.map(([label, line]) => ({ label, phrases: phrases(line) }));
  const labels = [...new Set(rows.map((r) => r.label))];
  return labels.flatMap((label) => {
    const counts = new Map();
    for (const row of rows.filter((r) => r.label === label)) {
      for (const phrase of row.phrases) counts.set(phrase, (counts.get(phrase) || 0) + 1);
    }
    const other = rows.filter((r) => r.label !== label);
    const choices = [...counts].filter(([phrase, count]) =>
      count >= 2 && !other.some((r) => r.phrases.has(phrase))
    ).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length || a[0].localeCompare(b[0]));
    return choices.length ? [{ label, phrase: choices[0][0], support: choices[0][1] }] : [];
  });
}
export function evaluate() {
  const rules = learn();
  const results = holdout.map(([expected, line]) => {
    const found = rules.filter((r) => line.includes(r.phrase)).map((r) => r.label);
    return { expected, found, correct: found.length === 1 && found[0] === expected };
  });
  return { rules, correct: results.filter((r) => r.correct).length, total: results.length, results };
}
if (typeof process !== "undefined" && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(evaluate(), null, 2));
}
