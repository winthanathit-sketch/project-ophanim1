import { describe, expect, it } from "vitest";
import { PATTERNS, TH, translateTh } from "@/lib/i18n/th";

describe("translateTh", () => {
  it("translates exact UI strings, ignoring extra whitespace", () => {
    expect(translateTh("Request access")).toBe("ขอเข้าใช้งาน");
    expect(translateTh("  Pending   requests ")).toBe("คำขอที่รออนุมัติ");
  });

  it("translates data-built strings through patterns", () => {
    expect(translateTh("Look up 1.2.3.4 on VirusTotal")).toBe("ค้นหา 1.2.3.4 ใน VirusTotal");
    expect(translateTh("Set ABUSEIPDB_API_KEY to enable")).toBe("ตั้งค่า ABUSEIPDB_API_KEY เพื่อเปิดใช้");
    expect(translateTh("13/92 vendors flagged malicious, 3 suspicious")).toBe(
      "ผู้ตรวจ 13/92 รายระบุว่าอันตราย, 3 suspicious",
    );
    expect(translateTh("This URL looks suspicious.")).toBe("URLนี้น่าสงสัย");
  });

  it("translates a paragraph sentence by sentence, keeping unknown sentences", () => {
    expect(
      translateTh(
        "This address looks clean. None of the 2 TI sources flagged this address, though 1 source reports adverse data below the flagging threshold.",
      ),
    ).toBe("ที่อยู่นี้ดูสะอาด แหล่ง TI ทั้ง 2 แห่งไม่ได้ระบุว่าที่อยู่นี้มีความเสี่ยง แต่มี 1 แหล่งรายงานข้อมูลเชิงลบที่ต่ำกว่าเกณฑ์");
    expect(translateTh("This file looks clean. Something new here.")).toBe("ไฟล์นี้ดูสะอาด Something new here.");
    expect(translateTh("Unknown one. Unknown two.")).toBeNull();
  });

  it("leaves unknown text, data and blanks alone", () => {
    expect(translateTh("185.220.101.1")).toBeNull();
    expect(translateTh("VirusTotal")).toBeNull();
    expect(translateTh("   ")).toBeNull();
  });

  it("has a Thai value for every key and pattern", () => {
    for (const v of Object.values(TH)) expect(v.length).toBeGreaterThan(0);
    for (const p of PATTERNS) expect(p.to.length).toBeGreaterThan(0);
  });
});

import { langFrom } from "@/lib/i18n/lang";
describe("langFrom", () => {
  it("defaults to Thai", () => {
    expect(langFrom(undefined)).toBe("th");
    expect(langFrom("xx")).toBe("th");
    expect(langFrom("en")).toBe("en");
  });
});
