import { createServer } from "node:http";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const random = () => randomBytes(32).toString("base64url");
const digest = (value) => createHash("sha256").update(value).digest("hex");
const cookieName = "lab_session";
const headers = {
  "Content-Security-Policy": "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cache-Control": "no-store",
};
const page = (title, body) => '<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + title + '</title><link rel="stylesheet" href="/style.css"></head><body><main><p class="eyebrow">LOCAL SECURITY LAB</p><h1>' + title + '</h1>' + body + '</main></body></html>';
const login = (message = "") => page("เข้าสู่ระบบ", '<p>' + message + '</p><form method="post" action="/login"><label>ชื่อผู้ใช้<input name="username" autocomplete="username" required maxlength="128"></label><label>รหัสผ่าน<input name="password" type="password" autocomplete="current-password" required maxlength="256"></label><button>เข้าสู่ระบบ</button></form>');
const readCookie = (req) => {
  const matches = (req.headers.cookie || "").split(";").map((s) => s.trim()).filter((s) => s.startsWith(cookieName + "="));
  if (matches.length !== 1) return null;
  const value = matches[0].slice(cookieName.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
};
const cookie = (value, maxAge) => cookieName + "=" + value + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + maxAge;

function readForm(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 4096) { reject(new Error("too_large")); return; }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (size <= 4096) resolve(new URLSearchParams(Buffer.concat(chunks).toString("utf8")));
    });
    req.on("error", reject);
    req.on("aborted", () => reject(new Error("aborted")));
  });
}

// The caller must bind to 127.0.0.1. This lab deliberately has no proxy or public deployment mode.
export async function createLab({ username = "student", password, maxAttempts = 5, windowMs = 60000, idleMs = 900000, absoluteMs = 3600000, onEvent = () => {}, rateClock = () => performance.now() } = {}) {
  if (!password || password.length < 12) throw new Error("Use a synthetic password of at least 12 characters");
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 1000 || !Number.isFinite(windowMs) || windowMs < 1) throw new Error("Invalid rate limit");
  const salt = randomBytes(16);
  const expected = await derive(password, salt, 32, options);
  const sessions = new Map();
  const buckets = new Map();
  let activeHashes = 0;
  const prune = (now) => {
    for (const [key, s] of sessions) if (now - s.last > idleMs || now - s.created > absoluteMs) sessions.delete(key);
    const rateNow = rateClock();
    for (const [key, b] of buckets) if (rateNow >= b.until) buckets.delete(key);
  };
  const sessionFor = (req, now) => {
    const token = readCookie(req);
    if (!token) return null;
    const key = digest(token);
    const s = sessions.get(key);
    if (!s || now - s.last > idleMs || now - s.created > absoluteMs) { sessions.delete(key); return null; }
    s.last = now;
    return { key, ...s };
  };
  const server = createServer({ maxHeaderSize: 8192 }, async (req, res) => {
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    const send = (status, body, type = "text/html; charset=utf-8") => {
      res.writeHead(status, { "Content-Type": type });
      res.end(body);
    };
    const rejectEarly = (status, body) => {
      res.setHeader("Connection", "close");
      return send(status, body, "text/plain");
    };
    const redirect = () => { res.writeHead(303, { Location: "/" }); res.end(); };
    const port = server.address()?.port;
    const host = req.headers.host;
    if (!port || !["127.0.0.1:" + port, "localhost:" + port].includes(host)) return send(400, "Invalid host", "text/plain");
    const origin = "http://" + host;
    const path = (req.url || "").split("?")[0];
    const now = Date.now();
    prune(now);
    if (req.method === "GET" && path === "/style.css") return send(200, 'body{font:16px system-ui,sans-serif;background:#101827;color:#e5edf7;margin:0}main{max-width:420px;margin:12vh auto;padding:28px;background:#192638;border:1px solid #35465d;border-radius:16px}label,input,button{display:block}label{margin:16px 0}input,button{box-sizing:border-box;width:100%;padding:12px;border-radius:8px;border:1px solid #536782;font:inherit}input{margin-top:6px;background:#101827;color:inherit}button{background:#69d6c6;color:#102020;font-weight:700;cursor:pointer}.eyebrow{color:#69d6c6;font-size:12px;letter-spacing:.15em}', "text/css; charset=utf-8");
    if (req.method === "GET" && path === "/") {
      const s = sessionFor(req, now);
      return send(200, s ? page("เข้าสู่ระบบสำเร็จ", '<p>บัญชีทดลองได้รับการยืนยันแล้ว</p><form method="post" action="/logout"><input type="hidden" name="csrf" value="' + s.csrf + '"><button>ออกจากระบบ</button></form>') : login());
    }
    if (req.method !== "POST" || !["/login", "/logout"].includes(path)) return send(404, "Not found", "text/plain");
    if (req.headers.origin !== origin || (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")) return rejectEarly(403, "Forbidden");
    if ((req.headers["content-type"] || "").split(";")[0].trim().toLowerCase() !== "application/x-www-form-urlencoded") return rejectEarly(415, "Unsupported media type");
    if (Number(req.headers["content-length"] || 0) > 4096) return rejectEarly(413, "Request too large");
    // Admit login requests before reading their bodies or performing password hashing.
    if (path === "/login") {
      const rateNow = rateClock();
      const ip = req.socket.remoteAddress || "unknown";
      let bucket = buckets.get(ip);
      if (!bucket) {
        if (buckets.size >= 2048) return rejectEarly(503, "Busy");
        bucket = { times: [], until: rateNow + windowMs };
        buckets.set(ip, bucket);
      }
      bucket.times = bucket.times.filter((time) => time > rateNow - windowMs);
      if (bucket.times.length >= maxAttempts) {
        onEvent("authentication rate limit exceeded");
        res.setHeader("Retry-After", String(Math.max(1, Math.ceil((bucket.times[0] + windowMs - rateNow) / 1000))));
        res.setHeader("Connection", "close");
        return send(429, login("ลองใหม่ภายหลัง"));
      }
      bucket.times.push(rateNow);
      bucket.until = rateNow + windowMs;
    }
    let form;
    try { form = await readForm(req); } catch { if (!res.destroyed) rejectEarly(413, "Invalid request"); return; }
    const fields = path === "/login" ? ["username", "password"] : ["csrf"];
    if ([...form.keys()].some((key) => !fields.includes(key)) || fields.some((key) => form.getAll(key).length !== 1)) return send(400, "Invalid form", "text/plain");
    const checkedAt = Date.now();
    if (path === "/logout") {
      const s = sessionFor(req, checkedAt);
      const csrf = form.get("csrf") || "";
      if (!s || !/^[A-Za-z0-9_-]{43}$/.test(csrf) || !timingSafeEqual(Buffer.from(csrf), Buffer.from(s.csrf))) return send(403, "Forbidden", "text/plain");
      sessions.delete(s.key);
      res.setHeader("Set-Cookie", cookie("", 0));
      return redirect();
    }
    const user = form.get("username") || "";
    const pass = form.get("password") || "";
    if (user.length > 128 || pass.length > 256 || activeHashes >= 2) return send(503, "Busy", "text/plain");
    activeHashes++;
    let valid = false;
    try {
      const candidate = await derive(pass, salt, 32, options);
      valid = timingSafeEqual(candidate, expected) && user === username;
    } catch { return send(503, "Busy", "text/plain"); } finally { activeHashes--; }
    if (!valid) { onEvent("authentication failed"); return send(401, login("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง")); }
    const old = sessionFor(req, Date.now());
    if (old) sessions.delete(old.key);
    if (sessions.size >= 256) return send(503, "Busy", "text/plain");
    const token = random();
    const created = Date.now();
    sessions.set(digest(token), { csrf: random(), created, last: created });
    onEvent("authentication succeeded");
    res.setHeader("Set-Cookie", cookie(token, Math.ceil(absoluteMs / 1000)));
    return redirect();
  });
  server.requestTimeout = 10000;
  server.headersTimeout = 5000;
  server.keepAliveTimeout = 1000;
  server.maxConnections = 64;
  server.maxRequestsPerSocket = 25;
  server.maxHeadersCount = 64;
  return server;
}
