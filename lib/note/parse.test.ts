import { describe, expect, it } from "vitest";
import { parseLog } from "./parse";

const first = (log: string) => parseLog(log).events[0];

describe("parseLog", () => {
  it("reads a time split over fields, and its zone when given", () => {
    const line = 'date=2026-12-23 time=08:15:02 devname="FGT-LAB" srcip=198.51.100.44 action=blocked';
    expect(first(line)).toMatchObject({ time: "2026-12-23 08:15:02", source: "FGT-LAB", src: "198.51.100.44" });
    expect(parseLog(line).timezone).toBe("unknown");
    const zoned = parseLog('date=2026-12-23 time=20:15:02 tz="+0000" srcip=198.51.100.44');
    expect(zoned.events[0].time).toBe("2026-12-24 03:15:02");
    expect(zoned.timezone).toBe("local");
    expect(zoned.hosts).toEqual([]);
  });

  it("does not take a signature name for a domain", () => {
    const log = 'attack="HTTP.URI.SQL.Injection" threatid=sql.injection msg="SQL.Injection seen" host=shop.example.com url=EVIL.EXAMPLE.NET';
    expect(parseLog(log).iocs).toEqual(["shop.example.com", "EVIL.EXAMPLE.NET"]);
  });

  it.each([
    ["action=reset", "stopped"],
    ['action="reset_client"', "stopped"],
    ["action=clear_session", "stopped"],
    ["action=drop_session", "stopped"],
    ["action=detected", "seen"],
    ["action=pass_session", "seen"],
    ["status=200", "seen"],
    ["action=allowed", "ok"],
    ["user asked for a password reset", undefined],
  ])("reads %s as %s", (text, outcome) => {
    expect(first(text).outcome).toBe(outcome);
  });
});
