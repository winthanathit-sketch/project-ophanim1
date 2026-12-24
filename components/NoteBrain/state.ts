import type { BlindResult } from "@/lib/note/brain";

export type SpotState = "caught" | "missed" | "idle";

/** How the AI has done on one scenario in the questions asked so far. */
export function stateOf(id: string, seen: BlindResult[]): SpotState {
  const asked = seen.filter((r) => r.attack && r.should.includes(id));
  if (asked.some((r) => r.saw.includes(id))) return "caught";
  return asked.length > 0 ? "missed" : "idle";
}
