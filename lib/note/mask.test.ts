import { describe, expect, it } from "vitest";
import { createMasker, redactSecrets } from "./mask";

describe("createMasker", () => {
  it("hides internal values, keeps external ones, and restores them", () => {
    const m = createMasker("ACME, FILE-SRV01, บริษัทเอ");
    const log =
      "user=somchai src=203.0.113.45 dst=10.1.2.3 host=file-srv01 mail=a.b@corp.co.th บริษัทเอจำกัด SOMCHAI 172.32.0.1 192.168.1.1";
    const safe = m.hide(log);
    for (const secret of ["somchai", "10.1.2.3", "file-srv01", "corp.co.th", "บริษัทเอ", "192.168.1.1"]) {
      expect(safe.toLowerCase()).not.toContain(secret);
    }
    expect(safe).toContain("203.0.113.45");
    expect(safe).toContain("172.32.0.1");
    expect(m.show("ผู้ใช้MASKED_USER_1ที่ MASKED_INTERNAL_IP_1")).toBe("ผู้ใช้somchaiที่ 10.1.2.3");
  });

  it("reuses one placeholder per value and remembers users across texts", () => {
    const m = createMasker();
    expect(m.hide("user=anna")).toBe("user=MASKED_USER_1");
    expect(m.hide("Anna logged in; user=MASKED_USER_1")).toBe("MASKED_USER_1 logged in; user=MASKED_USER_1");
    expect(m.show("MASKED_USER_9")).toBe("MASKED_USER_9");
  });

  it("keeps generic accounts, which matter to the analysis", () => {
    expect(createMasker().hide("user=root login failed user=12345")).toBe("user=root login failed user=12345");
  });
});

describe("redactSecrets", () => {
  it("removes secrets for good", () => {
    expect(redactSecrets(`password=hunter2 api_key: "a b" Authorization: Bearer xyz pwd='q'`)).toBe(
      "password=[REDACTED] api_key: [REDACTED] Authorization: [REDACTED] pwd=[REDACTED]",
    );
  });
});

it("stays fast on text made to slow it down", () => {
  const long = ["a", "a-", "a.", "1.", "password", "a@", "user=", 'password="'].map((s) => s.repeat(Math.ceil(100_000 / s.length)));
  for (const text of long) {
    const start = performance.now();
    redactSecrets(text);
    createMasker("acme").hide(text);
    expect(performance.now() - start, text.slice(0, 12)).toBeLessThan(1500);
  }
});
