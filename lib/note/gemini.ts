/**
 * The Gemini API, on the server only, with the key the admin saved on the note
 * page. The key is stored encrypted and never sent back to a browser. Errors
 * become a short code, because a provider's own message can quote the key.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import type { NoteStore } from "./store";

const BASE = "https://generativelanguage.googleapis.com/v1beta/";
const CONFIG_KEY = "note:gemini";
const PREFERRED = "gemini-flash-latest";
const NOT_TEXT = /image|tts|audio|live|embedding|robotics|computer|transcribe/;

export type GeminiErrorCode = "bad_key" | "rate_limited" | "timeout" | "unreachable" | "too_long" | "failed";

export class GeminiError extends Error {
  constructor(readonly code: GeminiErrorCode) {
    super(code);
    this.name = "GeminiError";
  }
}

export interface GeminiConfig {
  sealed: string;
  model: string;
  /** Confirmed as billed. Without it, only made-up training data is sent. */
  paid?: boolean;
}

export async function readGemini(store: NoteStore): Promise<GeminiConfig | null> {
  return (await store.get(CONFIG_KEY)) as GeminiConfig | null;
}

/** Save the settings, or remove the key with null. */
export async function writeGemini(store: NoteStore, config: GeminiConfig | null): Promise<void> {
  await store.set(CONFIG_KEY, config ?? "");
}

const cipherKey = (secret: string) => Buffer.from(hkdfSync("sha256", secret, "", "check:note:api-keys", 32));

export function seal(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cipherKey(secret), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

/** The key, or null when it was sealed with another AUTH_SECRET. */
export function unseal(sealed: string, secret: string): string | null {
  try {
    const raw = Buffer.from(sealed, "base64");
    const decipher = createDecipheriv("aes-256-gcm", cipherKey(secret), raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

function codeFor(status: number, body: string): GeminiErrorCode {
  if (status === 401 || status === 403 || /api key/i.test(body)) return "bad_key";
  return status === 429 ? "rate_limited" : "failed";
}

async function call(path: string, key: string, timeoutMs: number, body?: unknown): Promise<unknown> {
  try {
    const res = await fetch(BASE + path, {
      method: body ? "POST" : "GET",
      headers: { "x-goog-api-key": key, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new GeminiError(codeFor(res.status, await res.text()));
    return await res.json();
  } catch (err) {
    if (err instanceof GeminiError) throw err;
    throw new GeminiError(err instanceof Error && err.name === "TimeoutError" ? "timeout" : "unreachable");
  }
}

/** The text models a key can use, the suggested one first. */
export async function listModels(key: string): Promise<string[]> {
  const body = (await call("models?pageSize=1000", key, 20_000)) as {
    models?: { name: string; supportedGenerationMethods?: string[] }[];
  };
  const names = (body.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => m.name.replace("models/", ""))
    .filter((m) => m.startsWith("gemini") && !NOT_TEXT.test(m));
  return names.sort((a, b) => Number(b === PREFERRED) - Number(a === PREFERRED));
}

export async function askGemini(key: string, model: string, prompt: string): Promise<string> {
  const body = (await call(`models/${encodeURIComponent(model)}:generateContent`, key, 100_000, {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
  })) as { candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
  const candidate = body.candidates?.[0];
  if (candidate?.finishReason === "MAX_TOKENS") throw new GeminiError("too_long");
  const text = (candidate?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
  if (!text.trim()) throw new GeminiError("failed");
  return text;
}

/** The response for a failed call: a code, never the provider's message. */
export function geminiFailure(err: unknown): Response {
  if (err instanceof GeminiError) return Response.json({ error: err.code }, { status: 502 });
  console.error("[note] gemini failed:", err instanceof Error ? err.name : "unknown");
  return Response.json({ error: "failed" }, { status: 500 });
}
