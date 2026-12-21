import { describe, expect, it } from "vitest";
import { readRequestToken, requestToken } from "@/lib/access-token";

describe("request token", () => {
  const now = 1_800_000_000_000;

  it("round-trips a Gmail address", () => {
    const t = requestToken("a@gmail.com", "s", now);
    expect(readRequestToken(t, "s", now + 1000)).toBe("a@gmail.com");
  });

  it("refuses a wrong secret, a tampered body, a bad shape or no secret", () => {
    const t = requestToken("a@gmail.com", "s", now);
    expect(readRequestToken(t, "other", now)).toBeNull();
    const forged = Buffer.from(`b@gmail.com|${now}`).toString("base64url") + "." + t.split(".")[1];
    expect(readRequestToken(forged, "s", now)).toBeNull();
    expect(readRequestToken("nodot", "s", now)).toBeNull();
    expect(readRequestToken(t + "x", "s", now)).toBeNull();
    expect(readRequestToken(42, "s", now)).toBeNull();
    expect(readRequestToken(t, undefined, now)).toBeNull();
  });

  it("expires after an hour", () => {
    const t = requestToken("a@gmail.com", "s", now);
    expect(readRequestToken(t, "s", now + 61 * 60 * 1000)).toBeNull();
  });

  it("uses the clock by default", () => {
    expect(readRequestToken(requestToken("a@gmail.com", "s"), "s")).toBe("a@gmail.com");
  });
});
