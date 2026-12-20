import { describe, expect, it } from "vitest";
import { displayScore } from "@/lib/ti/display-score";
import type { SourceResult } from "@/lib/ti/types";

const base = { source: { id: "x", name: "X", url: "", category: "reputation", weight: 1 }, enabled: true, durationMs: 1 };
const r = (o: Partial<SourceResult>) => ({ ...base, ...o }) as SourceResult;

describe("displayScore", () => {
  it("shows VirusTotal's own ratio, not the risk score", () => {
    expect(displayScore(r({ status: "ok", score: 100, details: { maliciousVendors: 13, totalVendors: 92 } }))).toBe(14);
    expect(displayScore(r({ status: "ok", score: 100, details: { maliciousEngines: 46, totalEngines: 70 } }))).toBe(66);
  });

  it("falls back to the score for other sources", () => {
    expect(displayScore(r({ status: "ok", score: 85 }))).toBe(85);
    expect(displayScore(r({ status: "ok" }))).toBe(0);
    expect(displayScore(r({ status: "ok", score: 40, details: { maliciousVendors: 1, totalVendors: 0 } }))).toBe(40);
  });

  it("has nothing to place for a source that did not answer", () => {
    expect(displayScore(r({ status: "error" }))).toBeNull();
  });
});
