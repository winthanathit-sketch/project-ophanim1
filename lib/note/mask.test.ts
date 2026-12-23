import { describe, expect, it } from "vitest";
import { countRepeats, createMasker, redactSecrets } from "./mask";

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

describe("countRepeats", () => {
  it("counts lines that differ only by time", () => {
    const log = "2026-12-23 02:10:04 fail a\n\n2026-12-23 02:11:20 fail a\n2026-12-23 02:12:00 ok\n1:00 x\n2:00 x\n3:00 x";
    expect(countRepeats(log).split("\n")).toEqual([
      "3 lines | first: 1:00 x | last: 3:00 x",
      "2 lines | first: 2026-12-23 02:10:04 fail a | last: 2026-12-23 02:11:20 fail a",
    ]);
  });
});
