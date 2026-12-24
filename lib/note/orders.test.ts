import { expect, it } from "vitest";
import blind from "@/note-ai/blind.json";
import { lessonsLeft, orderById, ORDERS, type Order } from "./orders";
import { scenarioById, trainingPrompt } from "./trainer";

it("holds only orders that can run and are safe to publish", () => {
  expect(new Set(ORDERS.map((o) => o.id)).size).toBe(ORDERS.length);
  for (const o of ORDERS) {
    expect(o.id).toMatch(new RegExp(`^${o.by}-\\d{3}$`));
    expect(["claude", "gpt"]).toContain(o.by);
    expect(scenarioById(o.scenario), o.id).toBeDefined();
    expect([1, 2, 3]).toContain(o.rounds);
    expect(o.teach.length).toBeGreaterThan(20);
    expect(o.teach.length).toBeLessThanOrEqual(400);
    // No address, email, domain or link, and nothing from the blind exam.
    expect(o.teach).not.toMatch(/\d{1,3}(?:\.\d{1,3}){3}|@|https?:|\b[\w-]+\.(?:com|net|org|th|io)\b/i);
    for (const line of blind.cases.flatMap((c) => c.log)) expect(o.teach).not.toContain(line);
  }
});

it("runs one lesson of every order before any second one, and none twice", () => {
  const order = (id: string, rounds: number): Order => ({ id, by: "gpt", scenario: "c2", rounds, teach: "x" });
  const list = [order("a", 2), order("b", 1), order("c", 3)];
  expect(lessonsLeft({}, list).map((o) => o.id)).toEqual(["a", "b", "c", "a", "c", "c"]);
  expect(lessonsLeft({ a: 1, b: 1, c: 9 }, list).map((o) => o.id)).toEqual(["a"]);
  expect(lessonsLeft({}).length).toBe(ORDERS.reduce((n, o) => n + o.rounds, 0));
});

it("puts the order in Gemini's instructions", () => {
  const order = orderById(ORDERS[0].id)!;
  const scenario = scenarioById(order.scenario)!;
  expect(trainingPrompt(scenario, [], order)).toContain(order.teach);
  expect(trainingPrompt(scenario, [])).not.toContain("This lesson");
});
