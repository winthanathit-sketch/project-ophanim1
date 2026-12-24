import { afterEach, expect, it, vi } from "vitest";
import type { SourceResult } from "@/lib/ti/types";
import { addReputation, lookUp, lookupable, readVirusTotal } from "./reputation";

afterEach(() => vi.unstubAllGlobals());

const result = (status: string, summary?: string) => ({
  sources: [{ source: { id: "virustotal" }, status, summary } as unknown as SourceResult],
});

it("offers only outside indicators, never internal ones or links", () => {
  const log = `src=198.51.100.4 dst=10.1.1.1 host=bad.example.com https://x.example.net/a ${"a".repeat(64)} mail=boss@example.org`;
  const found = lookupable(log);
  expect(found.map((x) => x.kind)).toEqual(["hash", "domain", "domain", "ip"]);
  expect(JSON.stringify(found)).not.toMatch(/10\\.1|boss@|https/);
});

it("reads the count, no record, and an unavailable source", () => {
  expect(readVirusTotal("x", result("ok", "12/94 vendors flagged malicious"))).toMatchObject({ detections: "12/94", state: "found" });
  expect(readVirusTotal("x", result("ok", "File not found in VirusTotal")).state).toBe("unknown");
  expect(readVirusTotal("x", result("skipped")).state).toBe("unavailable");
  expect(readVirusTotal("x", {}).state).toBe("unavailable");
});

it("asks the app's own check, and survives a failure", async () => {
  const fetched = vi.fn(async (url: string) => (url ? Response.json(result("ok", "0/90 vendors")) : Response.error()));
  vi.stubGlobal("fetch", fetched);
  expect((await lookUp("198.51.100.4", "ip")).detections).toBe("0/90");
  expect(fetched).toHaveBeenCalledWith("/api/check?ip=198.51.100.4");
  vi.stubGlobal("fetch", async () => new Response("", { status: 429 }));
  expect((await lookUp("198.51.100.4", "ip")).state).toBe("unavailable");
  vi.stubGlobal("fetch", () => Promise.reject(new Error("down")));
  expect((await lookUp("198.51.100.4", "ip")).state).toBe("unavailable");
});

it("adds results to the evidence once", () => {
  const note = "5. Evidence :\n- a\n6. Analysis :\n- b";
  const found = { ioc: "198.51.100.4", detections: "1/90", state: "found" as const };
  const once = addReputation(note, "en", [found]);
  expect(once).toBe("5. Evidence :\n- a\n- VirusTotal 198[.]51[.]100[.]4: 1/90 vendors flagged it\n6. Analysis :\n- b");
  expect(addReputation(once, "en", [found])).toBe(once);
  expect(addReputation(note, "th", [{ ...found, state: "unknown" }])).toContain("ไม่มีข้อมูล");
  expect(addReputation("edited", "en", [found])).toBe("edited");
});
