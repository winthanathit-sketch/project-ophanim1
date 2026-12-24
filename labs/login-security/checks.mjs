import assert from "node:assert/strict";
import { createLab } from "./server.mjs";
import { evaluate } from "./learn.mjs";
import { classify, evaluateSecurityLearner } from "./security-learning.mjs";

export async function runChecks() {
  const password = "synthetic-test-password-2026";
  const events = [];
  const server = await createLab({ password, maxAttempts: 3, onEvent: (event) => events.push(event) });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const post = (path, fields, extra = {}) => fetch(base + path, {
    method: "POST", redirect: "manual",
    headers: { Origin: base, "Content-Type": "application/x-www-form-urlencoded", ...extra },
    body: new URLSearchParams(fields),
  });
  const checks = [];
  try {
    let response = await fetch(base);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("referrer-policy"), "same-origin");
    checks.push("หน้าเข้าสู่ระบบและ security headers");
    response = await post("/login", { username: "student", password }, { Origin: "https://example.com" });
    assert.equal(response.status, 403);
    response = await post("/login", { username: "student", password }, { Origin: "null" });
    assert.equal(response.status, 403);
    response = await post("/login", { username: "student", password }, { "Sec-Fetch-Site": "cross-site" });
    assert.equal(response.status, 403);
    checks.push("ปฏิเสธคำขอข้าม origin");
    response = await post("/login", { username: "student", password: "incorrect" });
    assert.equal(response.status, 401);
    checks.push("รหัสผ่านผิดถูกปฏิเสธ");
    response = await post("/login", { username: "student", password });
    assert.equal(response.status, 303);
    const setCookie = response.headers.get("set-cookie");
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
    const session = setCookie.split(";")[0];
    response = await fetch(base, { headers: { Cookie: session } });
    const html = await response.text();
    const csrf = html.match(/name="csrf" value="([A-Za-z0-9_-]+)"/)?.[1];
    assert.ok(csrf);
    checks.push("ล็อกอินสำเร็จและตั้งค่า session cookie");
    response = await post("/logout", { csrf: "invalid" }, { Cookie: session });
    assert.equal(response.status, 403);
    response = await post("/logout", { csrf: "ก".repeat(43) }, { Cookie: session });
    assert.equal(response.status, 403);
    response = await post("/logout", { csrf }, { Cookie: session });
    assert.equal(response.status, 303);
    response = await fetch(base, { headers: { Cookie: session } });
    assert.doesNotMatch(await response.text(), /เข้าสู่ระบบสำเร็จ/);
    checks.push("ตรวจ CSRF และยกเลิก session เมื่อออกจากระบบ");
    response = await post("/login", { username: "student", password: "incorrect" });
    assert.equal(response.status, 401);
    response = await post("/login", { username: "student", password: "incorrect" });
    assert.equal(response.status, 429);
    assert.ok(response.headers.get("retry-after"));
    checks.push("จำกัดความถี่การเข้าสู่ระบบ");
    assert.deepEqual(events, ["authentication failed", "authentication succeeded", "authentication failed", "authentication rate limit exceeded"]);
    checks.push("เหตุการณ์จำลองไม่มีรหัสผ่านหรือชื่อผู้ใช้");
    const learning = evaluate();
    assert.equal(learning.correct, learning.total);
    const securityLearning = evaluateSecurityLearner();
    assert.equal(securityLearning.correct, securityLearning.total);
    assert.equal(classify(""), null);
    checks.push("ตัวเรียนรู้เทคนิคผ่านชุดแยก " + securityLearning.correct + "/" + securityLearning.total);
    checks.push("ตัวเรียนรู้กฎผ่านชุดข้อมูลสังเคราะห์แยกไว้ " + learning.correct + "/" + learning.total);
    return { checks, learning };
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
