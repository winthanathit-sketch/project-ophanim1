import { createLab } from "./server.mjs";

// The project AI supplies assess(). Only the predefined loopback checks below
// can run. No target, command, credential list or user log is accepted.
const summarize = (a) => ({
  verdict: a.verdict, severity: a.severity, confidence: a.confidence,
  findings: a.findings.map((f) => ({ id: f.scenario.id, outcome: f.outcome })),
});
const syntheticLine = (index, status, user = "student") =>
  "2026-12-24 09:00:" + String(index).padStart(2, "0") +
  " login " + (status === 401 ? "failed" : status === 429 ? "rate limited" : "accepted") +
  " user=" + user + " src=198.51.100.10";

async function open(maxAttempts) {
  const password = "synthetic-project-agent-password";
  const server = await createLab({ password, maxAttempts });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const login = async (valid = false, cookie = "") => {
    const response = await fetch(base + "/login", {
      method: "POST", redirect: "manual",
      headers: { Origin: base, "Content-Type": "application/x-www-form-urlencoded", ...(cookie ? { Cookie: cookie } : {}) },
      body: new URLSearchParams({ username: "student", password: valid ? password : "synthetic-invalid" }),
    });
    const result = { status: response.status, cookie: response.headers.get("set-cookie")?.split(";")[0] || "" };
    await response.text();
    return result;
  };
  const authenticated = async (cookie) => {
    const response = await fetch(base, { headers: { Cookie: cookie } });
    return (await response.text()).includes("เข้าสู่ระบบสำเร็จ");
  };
  const close = async () => { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); };
  return { login, authenticated, close };
}

export async function runProjectAgent(assess) {
  const lab = await open(5);
  const steps = [];
  try {
    const events = [];
    for (let i = 0; i < 3; i++) events.push(syntheticLine(i, (await lab.login()).status));
    const first = summarize(assess(events.join("\n")));
    steps.push({ check: "initial authentication observations", ai: first });
    // Follow-up selection uses the actual project assessment.
    if (!first.findings.some((f) => f.id === "brute-force")) {
      steps.push({ check: "follow-up", status: "manual review", passed: false, reason: "No matching project finding" });
    } else {
      const statuses = [];
      for (let i = 3; i < 6; i++) {
        const response = await lab.login();
        statuses.push(response.status);
        events.push(syntheticLine(i, response.status));
      }
      const next = summarize(assess(events.join("\n")));
      steps.push({ check: "throttle", statuses, passed: statuses.includes(429), ai: next,
        code: "server.mjs: login admission" });
      if (statuses.includes(429) && next.findings.some((f) => f.id === "brute-force")) {
        const sessionLab = await open(10);
        try {
          const a = await sessionLab.login(true);
          const b = await sessionLab.login(true, a.cookie);
          const oldValid = await sessionLab.authenticated(a.cookie);
          const newValid = await sessionLab.authenticated(b.cookie);
          steps.push({ check: "session rotation", passed: Boolean(a.cookie && b.cookie && a.cookie !== b.cookie && !oldValid && newValid),
            oldValid, newValid, code: "server.mjs: successful login and sessionFor" });
        } finally { await sessionLab.close(); }
      }
    }
    const benign = [
      "2026-12-24 09:00:00 login failed user=alice src=198.51.100.12",
      "2026-12-24 09:00:01 login failed user=bob src=198.51.100.12",
      "2026-12-24 09:00:02 login failed user=carol src=198.51.100.12",
    ].join("\n");
    const control = summarize(assess(benign));
    steps.push({ check: "synthetic shared gateway control", ai: control,
      passed: !control.findings.some((f) => f.id === "brute-force"),
      note: "Three different users alone do not establish repeated guessing of one account." });
    const mixed = [
      "2026-12-24 09:03:00 login failed user=alice src=198.51.100.15",
      "2026-12-24 09:03:01 login failed user=alice src=198.51.100.15",
      "2026-12-24 09:03:02 login failed user=alice src=198.51.100.15",
      "2026-12-24 09:03:03 login failed user=bob src=198.51.100.15",
      "2026-12-24 09:03:04 login accepted user=bob src=198.51.100.15",
    ].join("\n");
    const mixedControl = summarize(assess(mixed));
    steps.push({ check: "synthetic mixed-account control", ai: mixedControl,
      passed: mixedControl.findings.some((f) => f.id === "brute-force") &&
        !mixedControl.findings.some((f) => f.id === "account-compromise"),
      note: "A single failure for another account does not establish account compromise." });
    return { scope: "temporary 127.0.0.1 only", steps };
  } finally { await lab.close(); }
}
