import type { NextRequest } from "next/server";
import { authSecret } from "@/lib/auth-secret";
import { noteCaller, readBody, refuse, textField, type Caller } from "@/lib/note/access";
import {
  askGemini, GeminiError, listModels, readGemini, seal, unseal, writeGemini,
} from "@/lib/note/gemini";
import { helperPrompt, readHelp } from "@/lib/note/helper";
import { redactSecrets } from "@/lib/note/mask";
import { overLimit } from "@/lib/rate-limit";
import { getRedis } from "@/lib/ti/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Each request is a paid call. */
const PER_MINUTE = 6;

async function open(adminOnly: boolean) {
  const caller: Caller | Response = await noteCaller();
  if (caller instanceof Response) return caller;
  if (adminOnly && !caller.admin) return refuse("admin_only", 403);
  const store = getRedis();
  const secret = authSecret();
  return store && secret ? { caller, store, secret } : refuse("no_store", 503);
}

function failure(err: unknown): Response {
  if (err instanceof GeminiError) return refuse(err.code, 502);
  console.error("[note] gemini failed:", err instanceof Error ? err.name : "unknown");
  return refuse("failed", 500);
}

/** Whether Gemini is set up. Never the key. */
export async function GET(): Promise<Response> {
  const opened = await open(false);
  if (opened instanceof Response) return opened;
  const config = await readGemini(opened.store);
  return Response.json({ model: config ? config.model : null });
}

/** Save a key, after trying it, or change the model of the saved one. */
export async function PUT(request: NextRequest): Promise<Response> {
  const opened = await open(true);
  if (opened instanceof Response) return opened;
  const { store, secret } = opened;
  const body = await readBody(request);
  const saved = await readGemini(store);
  const given = textField(body?.key, 500);
  // Google may use what is sent with an unpaid key to improve its products.
  if (given && body?.paid !== true) return refuse("gemini_unpaid", 409);
  const key = given || (saved && unseal(saved.sealed, secret));
  if (!key || /\s/.test(key)) return refuse("bad_input", 400);
  try {
    const models = await listModels(key);
    const wanted = textField(body?.model, 120) || saved?.model;
    const model = models.find((m) => m === wanted) ?? models[0];
    if (!model) return refuse("no_model", 409);
    await writeGemini(store, { sealed: given ? seal(key, secret) : saved!.sealed, model });
    return Response.json({ model, models });
  } catch (err) {
    return failure(err);
  }
}

export async function DELETE(): Promise<Response> {
  const opened = await open(true);
  if (opened instanceof Response) return opened;
  await writeGemini(opened.store, null);
  return Response.json({ model: null });
}

/** Have Gemini help with one note, already masked by the browser. */
export async function POST(request: NextRequest): Promise<Response> {
  const opened = await open(false);
  if (opened instanceof Response) return opened;
  const { caller, store, secret } = opened;
  const body = await readBody(request);
  const log = textField(body?.log, 100_000);
  const th = textField(body?.th, 40_000);
  const en = textField(body?.en, 40_000);
  if (!log || !th || !en) return refuse("bad_input", 400);

  const config = await readGemini(store);
  const key = config && unseal(config.sealed, secret);
  if (!config || !key) return refuse("no_key", 409);
  const { limited } = await overLimit(store, `gemini:${caller.email}`, PER_MINUTE);
  if (limited) return refuse("rate_limited", 429);

  // Masked already; secrets are cut again in case a browser did not.
  const input = { log: redactSecrets(log), th: redactSecrets(th), en: redactSecrets(en) };
  try {
    const help = readHelp(await askGemini(key, config.model, helperPrompt(input)), input);
    return help ? Response.json(help) : refuse("bad_answer", 502);
  } catch (err) {
    return failure(err);
  }
}
