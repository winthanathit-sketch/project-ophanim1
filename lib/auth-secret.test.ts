import { describe, expect, it } from "vitest";
import { authSecret } from "@/lib/auth-secret";

describe("authSecret", () => {
  it("prefers AUTH_SECRET", () => {
    expect(authSecret({ AUTH_SECRET: " s ", AUTH_GOOGLE_SECRET: "g" })).toBe("s");
  });

  it("derives a stable key from AUTH_GOOGLE_SECRET that is not the secret itself", () => {
    const a = authSecret({ AUTH_GOOGLE_SECRET: "g" });
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toBe("g");
    expect(authSecret({ AUTH_SECRET: "", AUTH_GOOGLE_SECRET: "g" })).toBe(a);
    expect(authSecret({ AUTH_GOOGLE_SECRET: "h" })).not.toBe(a);
  });

  it("returns undefined with neither set", () => {
    expect(authSecret({})).toBeUndefined();
    expect(authSecret({ AUTH_GOOGLE_SECRET: "  " })).toBeUndefined();
  });

  it("reads process.env by default", () => {
    expect(authSecret()).toBe(authSecret(process.env));
  });
});
