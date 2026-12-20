import { afterEach, describe, expect, it, vi } from "vitest";
import { dnsQuestion, jsonOutcome, quad9Source, quad9Verdict, wireOutcome } from "./quad9";
import { dohQuery } from "../../dns/doh";

vi.mock("../../dns/doh", () => ({ RESOLVERS: { cloudflare: "https://cloudflare-dns.com/dns-query" }, dohQuery: vi.fn() }));

const answer = Buffer.from([0xc0, 0x0c, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 8, 8, 8, 8]);
function packet(flags: number, hasAnswer = false): Buffer {
  const base = dnsQuestion("example.com");
  base.writeUInt16BE(flags, 2);
  base.writeUInt16BE(hasAnswer ? 1 : 0, 6);
  return hasAnswer ? Buffer.concat([base, answer]) : base;
}

const signal = new AbortController().signal;
afterEach(() => { vi.unstubAllGlobals(); vi.mocked(dohQuery).mockReset(); });

describe("Quad9 wire format", () => {
  it("encodes a canonical IN/A question and rejects invalid names", () => {
    expect(dnsQuestion("example.com").toString("base64url")).toBe("AAABAAABAAAAAAAAB2V4YW1wbGUDY29tAAABAAE");
    expect(() => dnsQuestion("invalid..com")).toThrow();
    expect(() => dnsQuestion(`${"x".repeat(63)}.${"y".repeat(63)}.${"z".repeat(63)}.${"a".repeat(63)}`)).toThrow();
  });
  it("distinguishes A answers, NXDOMAIN, NODATA and resolver failures", () => {
    expect(wireOutcome(packet(0x8180, true))).toBe("resolves");
    expect(wireOutcome(packet(0x8183))).toBe("nxdomain");
    expect(wireOutcome(packet(0x8180))).toBe("nodata");
    expect(wireOutcome(packet(0x8182))).toBe("error");
    expect(wireOutcome(packet(0x8380, true))).toBe("error");
    expect(wireOutcome(Buffer.from([0]))).toBe("error");
    expect(wireOutcome(packet(0x8180, true).subarray(0, -1))).toBe("error");
  });
  it("distinguishes JSON control responses", () => {
    expect(jsonOutcome({ Status: 0, Answer: [{ type: 1, data: "8.8.8.8" }] })).toBe("resolves");
    expect(jsonOutcome({ Status: 0 })).toBe("nodata");
    expect(jsonOutcome({ Status: 3 })).toBe("nxdomain");
    expect(jsonOutcome(null)).toBe("error");
  });
});

describe("quad9Verdict", () => {
  it("scores an explicit NXDOMAIN only when the control resolves", () => {
    expect(quad9Verdict("nxdomain", "resolves")).toMatchObject({ status: "ok", malicious: true, score: 80 });
  });
  it("never treats a timeout or one-sided failure as clean", () => {
    expect(quad9Verdict("error", "resolves").status).toBe("error");
    expect(quad9Verdict("resolves", "error").status).toBe("error");
    expect(quad9Verdict("nodata", "resolves").score).toBeUndefined();
    expect(quad9Verdict("nxdomain", "nxdomain").score).toBeUndefined();
  });
  it("returns no threat-DNS signal when both resolve", () => {
    expect(quad9Verdict("resolves", "resolves")).toMatchObject({ status: "ok", score: 0 });
  });
});

describe("quad9Source.check", () => {
  it("uses the official HTTPS wire-format endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Uint8Array(packet(0x8180, true)), { headers: { "content-type": "application/dns-message" } }));
    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(dohQuery).mockResolvedValue({ Status: 0, Answer: [{ type: 1, data: "8.8.8.8" }] });
    expect(await quad9Source.check("example.com", signal)).toMatchObject({ status: "ok", score: 0 });
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("https://dns.quad9.net/dns-query?dns="), expect.objectContaining({ signal }));
    expect(quad9Source.isEnabled()).toBe(true);
  });
  it("reports failed or non-DNS responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("error", { status: 403 })));
    vi.mocked(dohQuery).mockRejectedValue(new Error("blocked"));
    expect((await quad9Source.check("example.com", signal)).status).toBe("error");
  });
});
