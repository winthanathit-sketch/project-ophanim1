/**
 * Concept matching: rules about what happened, not which words said it.
 *
 * Words map to ideas in note-ai/concepts.json, and a rule names the ideas that
 * must meet in one line: "delete" near "backup" covers "restore points were
 * wiped" as well as "snapshots erased", in Thai and English. One rule stands in
 * for dozens of phrases, so little needs teaching and nothing needs a model.
 *
 * Wide rules catch ordinary work too, so three things hold them back: the ideas
 * must be close together, a "no" just before a word cancels it, and any word for
 * routine work cancels the line.
 */
import file from "@/note-ai/concepts.json";

const CONCEPTS = file.concepts as Record<string, string[]>;
export const CONCEPT_RULES = file.rules as { scenario: string; all: string[] }[];

/** How far apart, in letters, the ideas of one rule may be. */
const NEAR = 90;
const NEGATED = 14;
const LINE_MAX = 600;

interface Spot {
  start: number;
  end: number;
}
const isWord = (c: string | undefined) => c !== undefined && /[a-z0-9]/.test(c);

function spotsOf(line: string, words: string[]): Spot[] {
  const spots: Spot[] = [];
  for (const word of words) {
    for (let at = line.indexOf(word); at >= 0; at = line.indexOf(word, at + word.length)) {
      const end = at + word.length;
      const inside = (isWord(word[0]) && isWord(line[at - 1])) || (isWord(word.at(-1)) && isWord(line[end]));
      if (!inside) spots.push({ start: at, end });
    }
  }
  return spots;
}

/** Whether one place for each idea fits within reach, starting from each place
 *  of the first idea. */
function meet(places: Spot[][]): boolean {
  return places[0].some((first) =>
    places.slice(1).every((list) => list.some((s) => Math.max(s.end, first.end) - Math.min(s.start, first.start) <= NEAR && s.start !== first.start)),
  );
}

/** The scenarios whose ideas meet in a line. */
export function conceptsIn(raw: string): string[] {
  const line = raw.toLowerCase().slice(0, LINE_MAX);
  // "Scheduled task" names a thing, not a routine.
  if (spotsOf(line.replaceAll("scheduled task", "task"), CONCEPTS.routine).length > 0) return [];
  const negated = spotsOf(line, CONCEPTS.negation);
  const cache = new Map<string, Spot[]>();
  const places = (concept: string) => {
    const known = cache.get(concept);
    if (known) return known;
    const spots = spotsOf(line, CONCEPTS[concept]).filter((s) => !negated.some((n) => n.end <= s.start && s.start - n.end <= NEGATED));
    cache.set(concept, spots);
    return spots;
  };
  const ids = CONCEPT_RULES.filter((r) => r.all.every((c) => places(c).length > 0) && meet(r.all.map(places))).map((r) => r.scenario);
  // Many accounts tried is a spray, which is more exact than guessing.
  return [...new Set(ids)].filter((id) => id !== "brute-force" || !ids.includes("password-spray"));
}
