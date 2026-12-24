/**
 * Training orders: what Claude and GPT tell Gemini to teach the AI. They live
 * in git, so each one is reviewed before it runs and holds nothing private.
 */
import file from "@/note-ai/orders.json";

export interface Order {
  id: string;
  by: "claude" | "gpt";
  scenario: string;
  /** How many lessons to run. */
  rounds: number;
  /** What Gemini should concentrate on, in English. */
  teach: string;
}
export const ORDERS = file.orders as Order[];

export const orderById = (id: unknown) => ORDERS.find((o) => o.id === id);

/** Lessons finished for each order id. */
export type Done = Record<string, number>;

/** Every lesson still to run: one of each order first, then second rounds. */
export function lessonsLeft(done: Done, orders: Order[] = ORDERS): Order[] {
  const left = orders.flatMap((order) =>
    Array.from({ length: Math.max(0, order.rounds - (done[order.id] ?? 0)) }, (_, k) => ({ order, k })),
  );
  return left.sort((a, b) => a.k - b.k).map((x) => x.order);
}

/** Failures that say nothing about the next lesson: Gemini was slow or busy. */
const PASSING = new Set(["timeout", "unreachable", "failed"]);
const IN_A_ROW = 3;

/** Passing failures in a row after a lesson ended with `code`, "" for success. */
export function nextSlow(code: string, slow: number): number {
  if (code === "") return 0;
  return PASSING.has(code) ? slow + 1 : slow;
}

/**
 * Whether the queue goes on after a lesson. One that failed is not marked done,
 * so it is still in the queue next time.
 */
export function goesOn(code: string, slow: number): boolean {
  return code === "" || code === "bad_answer" || (PASSING.has(code) && slow < IN_A_ROW);
}
