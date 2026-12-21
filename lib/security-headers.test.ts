import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "@/lib/security-headers";

describe("security headers", () => {
  it("locks framing and plugins, allows only the needed origins", () => {
    const csp = contentSecurityPolicy();
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-src https://www.openstreetmap.org https://web.archive.org");
    expect(csp).toContain("form-action 'self' https://accounts.google.com");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("allows eval only for the dev server", () => {
    expect(contentSecurityPolicy(true)).toContain("'unsafe-eval'");
  });

  it("sends HSTS, nosniff and deny-framing", () => {
    const h = Object.fromEntries(securityHeaders().map((x) => [x.key, x.value]));
    expect(h["Strict-Transport-Security"]).toMatch(/max-age=\d+/);
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["Cross-Origin-Resource-Policy"]).toBe("same-site");
  });
});
