import { request } from "node:http";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { createLab } from "./server.mjs";
import { classify, evaluateSecurityLearner } from "./security-learning.mjs";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function open(options) {
  const server = await createLab({ password: "synthetic-audit-password", ...options });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const post = (path, fields, extra = {}) => fetch(base + path, {
    method: "POST", redirect: "manual",
    headers: { Origin: base, "Content-Type": "application/x-www-form-urlencoded", ...extra },
    body: new URLSearchParams(fields),
  });
  const close = async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  };
  return { base, post, close };
}

// All probes target temporary loopback servers created above. No target argument,
// external network, real accounts or user supplied payloads are accepted.
export async function runAudit() {
  const findings = [];
  const record = (id, technique, location, passed, evidence, advice, signal) =>
    findings.push({ id, technique, location, passed, evidence, advice, ai: classify(signal) });
  const invalid = { username: "student", password: "synthetic-wrong-value" };
  let tick = 1000000;
  const window = await open({ maxAttempts: 2, windowMs: 1600, rateClock: () => tick });
  try {
    await window.post("/login", invalid);
    tick += 1100;
    await window.post("/login", invalid);
    tick += 600;
    const statuses = (await Promise.all([window.post("/login", invalid), window.post("/login", invalid)]))
      .map((r) => r.status).sort();
    record("rate-window", "Authentication throttling", "server.mjs login limiter",
      statuses.join(",") === "401,429", "Boundary response codes: " + statuses.join(", "),
      "Count attempts in a rolling window.", "login attempts " + (statuses.includes(429) ? "throttled" : "accepted") + " at window boundary");
  } finally { await window.close(); }

  const admission = await open({ maxAttempts: 1 });
  let partial;
  try {
    partial = request(admission.base + "/login", {
      method: "POST",
      headers: { Origin: admission.base, "Content-Type": "application/x-www-form-urlencoded", "Content-Length": "100" },
    });
    partial.on("error", () => {});
    partial.write("username=");
    await sleep(100);
    const response = await admission.post("/login", invalid);
    record("early-limit", "Request resource control", "server.mjs request admission",
      response.status === 429, "Second request while first body is incomplete: " + response.status,
      "Apply admission limits before reading the body.", "incomplete request body admission limit " + (response.status === 429 ? "enforced" : "missing"));
  } finally { partial?.destroy(); await admission.close(); }

  const normal = await open({ maxAttempts: 20, idleMs: 100 });
  try {
    const cross = await normal.post("/login", invalid, { Origin: "https://example.com" });
    record("csrf", "Cross-site request forgery", "server.mjs origin validation", cross.status === 403,
      "Cross-origin POST: " + cross.status, "Require exact origin for state changes.", "cross origin request " + (cross.status === 403 ? "rejected" : "accepted"));
    const login = await normal.post("/login", { username: "student", password: "synthetic-audit-password" });
    const cookie = login.headers.get("set-cookie")?.split(";")[0] || "";
    const second = await normal.post("/login", { username: "student", password: "synthetic-audit-password" }, { Cookie: cookie });
    const rotated = second.headers.get("set-cookie")?.split(";")[0] || "";
    const oldPage = await fetch(normal.base, { headers: { Cookie: cookie } });
    const oldValid = (await oldPage.text()).includes("เข้าสู่ระบบสำเร็จ");
    record("rotation", "Session fixation", "server.mjs successful login", Boolean(rotated && rotated !== cookie && !oldValid),
      "Old session remains valid after rotation: " + oldValid, "Rotate and invalidate the previous session.", "session rotation " + (oldValid ? "old token remains valid" : "invalidates old token"));
    await sleep(150);
    const expired = await fetch(normal.base, { headers: { Cookie: rotated } });
    const expiredValid = (await expired.text()).includes("เข้าสู่ระบบสำเร็จ");
    record("expiry", "Session expiration", "server.mjs sessionFor", !expiredValid,
      "Expired session accepted: " + expiredValid, "Enforce idle and absolute timeouts on the server.", "session expiration " + (expiredValid ? "expired token accepted" : "rejects expired token"));
    const marker = "<b>lab-marker</b>";
    const reflected = await normal.post("/login", { username: marker, password: "synthetic-wrong-value" });
    record("reflection", "Input reflection", "server.mjs login response",
      !(await reflected.text()).includes(marker), "Untrusted marker absent from response checked.",
      "Keep errors generic and encode any displayed input.", "input reflection checked in response");
    const duplicate = await normal.post("/login", [["username", "student"], ["username", "other"], ["password", "synthetic-wrong-value"]]);
    assert.equal(duplicate.status, 400);
    const oversized = await normal.post("/login", { username: "student", password: "x".repeat(5000) });
    assert.equal(oversized.status, 413);
    const wrongType = await normal.post("/login", invalid, { "Content-Type": "application/x-www-form-urlencoded-extra" });
    assert.equal(wrongType.status, 415);
  } finally { await normal.close(); }
  const aiCorrect = findings.filter((f) => f.ai?.label === f.id).length;
  return { passed: findings.filter((f) => f.passed).length, total: findings.length, aiCorrect, findings, learning: evaluateSecurityLearner() };
}
if (typeof process !== "undefined" && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runAudit();
  console.log(JSON.stringify(result, null, 2));
  if (result.passed !== result.total || result.aiCorrect !== result.total) process.exitCode = 1;
}
