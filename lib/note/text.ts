/** Small text algorithms shared by the note AI. Plain functions, no data. */

/** Damerau-Levenshtein: the least number of letters added, dropped, changed or
 *  swapped with a neighbour to turn one word into the other. Stops early once
 *  it must pass `limit`. */
export function editDistance(a: string, b: string, limit = 2): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const change = last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, change);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    if (Math.min(...row) > limit) return limit + 1;
    before = last;
    last = row;
  }
  return last[b.length];
}

/** Shannon entropy: how unpredictable the letters are, in bits for each. */
export function entropy(text: string): number {
  const counts = new Map<string, number>();
  for (const c of text) counts.set(c, (counts.get(c) ?? 0) + 1);
  return [...counts.values()].reduce((sum, n) => sum - (n / text.length) * Math.log2(n / text.length), 0);
}

/** Luhn's check digit, which every payment card number passes. */
export function passesLuhn(digits: string): boolean {
  const sum = [...digits].reverse().reduce((total, c, i) => {
    const n = Number(c) * (i % 2 ? 2 : 1);
    return total + (n > 9 ? n - 9 : n);
  }, 0);
  return digits.length > 0 && sum % 10 === 0;
}

/** The check digit of a Thai national ID (weights 13 to 2, modulo 11). */
export function isThaiId(digits: string): boolean {
  if (!/^[1-8]\d{12}$/.test(digits)) return false;
  const sum = [...digits.slice(0, 12)].reduce((total, c, i) => total + Number(c) * (13 - i), 0);
  return (11 - (sum % 11)) % 10 === Number(digits[12]);
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The longest run that keeps rising, not necessarily next to each other. */
export function longestRise(values: number[]): number {
  const tails: number[] = [];
  for (const v of values) {
    const at = tails.findIndex((t) => t >= v);
    tails[at < 0 ? tails.length : at] = v;
  }
  return tails.length;
}

/** Union-find: groups of things joined directly or through one another. */
export function unionFind(size: number) {
  const parent = Array.from({ length: size }, (_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  return { find, join: (a: number, b: number) => void (parent[find(a)] = find(b)) };
}
