import { describe, expect, it } from "vitest";
import { draftPrompt, finalPrompt, learnPrompt, parseLearned, splitNote } from "./prompts";

const input = { log: "LOG", counts: "", caseId: "", analyst: "", now: "now" };

describe("prompts", () => {
  it("puts the fixed rules after the team's instructions", () => {
    const p = finalPrompt({ ...input, counts: "3 lines", caseId: "C1", analyst: "A" }, { style: "STYLE", lessons: ["RULE"] }, ["DRAFT"]);
    expect(p.indexOf("STYLE")).toBeGreaterThan(0);
    expect(p.indexOf("RULE LEARNED") < p.indexOf("ALWAYS")).toBe(true);
    expect(p.indexOf("ALWAYS")).toBeGreaterThan(p.indexOf("- RULE"));
    expect(p).toContain("<draft>\nDRAFT");
    expect(p).toContain("Case ID: C1");
  });

  it("leaves out what is not there", () => {
    const none = { style: "", lessons: [] };
    expect(finalPrompt(input, none, [])).not.toContain("<draft>");
    expect(draftPrompt(input, none)).not.toContain("TEAM INSTRUCTIONS");
    expect(draftPrompt(input, none)).toContain("no repeated lines");
  });

  it("asks for the language that was not edited", () => {
    const e = { aiTh: "a", aiEn: "b", th: "c", en: "d" };
    expect(learnPrompt({ ...e, edited: "th" }, ["k"])).toContain('"synced" to the English note');
    expect(learnPrompt({ ...e, edited: "en" }, [])).toContain('"synced" to the Thai note');
    expect(learnPrompt({ ...e, edited: "both" }, [])).toContain('"synced" to an empty string');
  });
});

describe("splitNote", () => {
  it("splits at the separator, whole or arriving", () => {
    expect(splitNote("ก\n=====ENGLISH=====\nE")).toEqual({ th: "ก", en: "E" });
    expect(splitNote("ก\n=====ENG")).toEqual({ th: "ก", en: "" });
    expect(splitNote("ก\n=x")).toEqual({ th: "ก\n=x", en: "" });
    expect(splitNote("ก")).toEqual({ th: "ก", en: "" });
  });
});

describe("parseLearned", () => {
  it("reads fenced JSON and drops rules with masked data", () => {
    const text = '```json\n{"synced":" E ","lessons":["a","MASKED_USER_1 x",3,"","b"]}\n```';
    expect(parseLearned(text)).toEqual({ synced: "E", lessons: ["a", "b"] });
    expect(parseLearned("{}")).toEqual({ synced: "", lessons: [] });
    expect(parseLearned("no")).toBeNull();
  });
});
