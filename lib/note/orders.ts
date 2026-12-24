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
