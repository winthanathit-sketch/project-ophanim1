import type { NextRequest } from "next/server";
import { openNote as open, readBody, refuse, textField } from "@/lib/note/access";
import {
  askGemini, geminiFailure, listModels, readGemini, seal, unseal, writeGemini,
} from "@/lib/note/gemini";
import { helperPrompt, readHelp } from "@/lib/note/helper";
import { redactSecrets } from "@/lib/note/mask";
import { overLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Each request is a paid call. */
const PER_MINUTE = 6;

/** Whether Gemini is set up. Never the key. */
export async function GET(): Promise<Response> {
  const opened = await open(false);
  if (opened instanceof Response) return opened;
  const config = await readGemini(opened.store);
  return Response.json({ model: config ? config.model : null, paid: config?.paid === true });
}

/** Save a key, after trying it, or change the model of the saved one. */
export async function PUT(request: NextRequest): Promise<Response> {
  const opened = await open(true);
  if (opened instanceof Response) return opened;
  const { store, secret } = opened;
  const body = await readBody(request);
  const saved = await readGemini(store);
  const given = textField(body?.key, 500);
  const key = given || (saved && unseal(saved.sealed, secret));
  if (!key || /\s/.test(key)) return refuse("bad_input", 400);
  try {
    const models = await listModels(key);
    const wanted = textField(body?.model, 120) || saved?.model;
    const model = models.find((m) => m === wanted) ?? models[0];
    if (!model) return refuse("no_model", 409);
    const paid = typeof body?.paid === "boolean" ? body.paid : !given && saved?.paid === true;
    await writeGemini(store, { sealed: given ? seal(key, secret) : saved!.sealed, model, paid });
    return Response.json({ model, models, paid });
  } catch (err) {
    return geminiFailure(err);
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
  // Google may use what is sent with an unpaid key to improve its products.
  if (config.paid !== true) return refuse("gemini_unpaid", 409);
  const { limited } = await overLimit(store, `gemini:${caller.email}`, PER_MINUTE);
  if (limited) return refuse("rate_limited", 429);

  // Masked already; secrets are cut again in case a browser did not.
  const input = { log: redactSecrets(log), th: redactSecrets(th), en: redactSecrets(en) };
  try {
    const help = readHelp(await askGemini(key, config.model, helperPrompt(input)), input);
    return help ? Response.json(help) : refuse("bad_answer", 502);
  } catch (err) {
    return geminiFailure(err);
  }
}
