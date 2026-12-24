import { expect, it } from "vitest";
import { answer } from "./ask";
import { assess, writeNote } from "./engine";
import { createMasker, redactSecrets } from "./mask";
import { lookalikeOf } from "./signals";
import { editDistance, entropy, isThaiId, longestRise, median, passesLuhn, unionFind } from "./text";

const at = (seconds: number) => new Date(Date.UTC(2026, 11, 24, 3, 0, seconds)).toISOString().slice(0, 19).replace("T", " ");
const seen = (lines: string[]) => assess(lines.join("\n")).findings.map((f) => f.scenario.id);

it("counts the letters between two words, and gives up past the limit", () => {
  expect([editDistance("phising", "phishing"), editDistance("mlaware", "malware"), editDistance("same", "same")]).toEqual([1, 1, 0]);
  expect([editDistance("abcdef", "uvwxyz"), editDistance("a", "abcdef")]).toEqual([3, 3]);
});

it("measures, sorts and groups", () => {
  expect(entropy("aaaa")).toBe(0);
  expect(entropy("abcd")).toBe(2);
  expect([median([3, 1, 2]), median([4, 1, 2, 3])]).toEqual([2, 2.5]);
  expect(longestRise([0, 1, 3, 2, 4])).toBe(4);
  const u = unionFind(4);
  u.join(0, 1);
  u.join(1, 2);
  expect([u.find(0) === u.find(2), u.find(0) === u.find(3)]).toEqual([true, false]);
});

it("hides card and Thai ID numbers, and leaves other long numbers", () => {
  // Test numbers: the well-known Visa one, and an ID made up to fit the check.
  expect(passesLuhn("4111111111111111")).toBe(true);
  expect(isThaiId("1234567890121")).toBe(true);
  expect(isThaiId("1234567890122")).toBe(false);
  expect(redactSecrets("card 4111 1111 1111 1111 paid")).toBe("card [CARD] paid");
  expect(redactSecrets("id 1-2345-67890-12-1 เลขบัตรประชาชน 1234567890121")).toBe("id [THAI_ID] เลขบัตรประชาชน [THAI_ID]");
  const other = "session 4111111111111112 at 1766544000000 id 1-2345-67890-12-2 national id 1234567890122";
  expect(redactSecrets(other)).toBe(other);
  expect(createMasker().hide("4111-1111-1111-1111")).toBe("[CARD]");
});

it("sees an even beat, but not people or scheduled jobs", () => {
  const beat = (gap: (i: number) => number, extra = "") =>
    Array.from({ length: 8 }, (_, i) => `${at(gap(i))} FW01 src=10.1.1.5 dst=198.51.100.9 bytes=300 ${extra}`);
  expect(seen(beat((i) => i * 60))).toEqual(["c2"]);
  expect(seen(beat((i) => i * i * 20))).toEqual([]);
  expect(seen(beat((i) => i * 60, "app=ntp"))).toEqual([]);
  expect(seen(beat((i) => i * 60).slice(0, 5))).toEqual([]);
  expect(seen(beat((i) => i * 2))).toEqual([]);
  const note = writeNote(beat((i) => i * 60).join("\n"), { caseId: "", analyst: "", now: new Date(0) }, { rules: [], wording: [] });
  expect(note.en).toContain("contacted 198[.]51[.]100[.]9 8 times, every 60 seconds");
  expect(note.th).toContain("ทุก 60 วินาที");
});

it("sees random DNS names in number, not one odd name", () => {
  const names = ["q7x2kd9vplm4zt8rwn3bya", "m3z8qpt5xvw1kd7rjn2lhc", "z9k4wbt7mxq2pvd8rjs5nl", "h2v7nxq9kzt4wmd1prb8jc", "t5j8rwz3pkx7qnv2mdb9lh", "x1p6mzd4qkw9tvn7rjb3hs"];
  const log = (n: number) => names.slice(0, n).map((x, i) => `${at(i)} DNS01 query=${x}ab.example.net src=10.1.1.8`);
  expect(seen(log(6))).toEqual(["dns-tunnel"]);
  expect(seen(log(4))).toEqual([]);
  expect(seen(Array.from({ length: 6 }, (_, i) => `${at(i)} DNS01 query=www-mail-service-number-${"abcdef"[i]}.example.net`))).toEqual([]);
});

it("sees one upload far above the rest", () => {
  const log = (last: string) => ["12 MB", "15 MB", "11 MB", "14 MB", "13 MB", last].map((s, i) => `${at(i * 400)} PROXY user=u${i} uploaded ${s}`);
  expect(seen(log("9 GB"))).toEqual(["exfiltration"]);
  expect(seen(log("60 MB"))).toEqual([]);
  expect(seen(log("9 GB").slice(3))).toEqual([]);
});

it("sees a domain spelt like a brand, but not the brand", () => {
  expect(["paypa1.com", "rnicrosoft.com", "login-gooogle.net", "faceb00k.com"].map(lookalikeOf)).toEqual(["paypal", "microsoft", "google", "facebook"]);
  expect(["paypal.com", "mail.google.com", "paypay.ne.jp", "example.com", "googleapis.com"].map(lookalikeOf)).toEqual([null, null, null, null, null]);
  expect(seen([`${at(0)} MAIL link clicked paypa1.com user=dao`])).toEqual(["phishing"]);
});

it("reads failures close together as guessing, not three slips in a day", () => {
  const fails = (gap: number, n = 3) => Array.from({ length: n }, (_, i) => `${at(i * gap)} VPN01 login failed user=dao src=203.0.113.9`);
  expect(seen(fails(60))).toEqual(["brute-force"]);
  expect(seen(fails(3 * 3600))).toEqual([]);
  expect(seen(fails(3 * 3600, 10))).toEqual(["brute-force"]);
});

it("follows an attack from one user and machine to the next", () => {
  const a = assess([
    `${at(0)} PC-31 mail phishing link opened user=dao`,
    `${at(60)} PC-31 powershell.exe -enc AAAA`,
    `${at(120)} PC-31 schtasks /create /tn upd`,
    `${at(180)} PC-31 pass-the-hash suspected dst=10.1.4.20`,
    `${at(240)} NDR mimikatz seen src=10.1.4.20 user=svc_x`,
    `${at(300)} BACKUP7 vssadmin delete shadows user=svc_x`,
  ].join("\n"));
  expect(a.chain?.stages).toEqual(["entry", "run", "persist", "spread", "damage"]);
  expect([a.chain?.inOrder, a.verdict, a.severity]).toEqual([true, "TP", "Critical"]);
  // One firewall reporting three strangers is not an attack chain.
  expect(assess([`${at(0)} FW01 phishing user=a1`, `${at(9)} FW01 uac bypass user=b2`, `${at(19)} FW01 schtasks /create user=c3`].join("\n")).chain).toBeNull();
});

it("answers misspelt questions and finds the closest text", () => {
  const ids = (q: string) => answer(q).map((x) => x.id);
  expect(ids("what is phising")).toEqual(["phishing"]);
  expect(ids("ransomwere คืออะไร")).toEqual(["ransomware"]);
  expect(ids("collect memory evidence before power off")).toEqual(["forensics"]);
  for (const q of ["best pizza in town", "ราคาทองวันนี้", "how to cook rice", "weather tomorrow"]) expect(ids(q), q).toEqual([]);
});
