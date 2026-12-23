import type { NextRequest } from "next/server";
import { authSecret } from "@/lib/auth-secret";
import { noteCaller, readBody, refuse, textField } from "@/lib/note/access";
import { AiError, isProviderId, listModels, PROVIDER_IDS, type ProviderId } from "@/lib/note/providers";
import {
  addLesson,
  LESSON_MAX,
  readConfig,
  seal,
  STYLE_MAX,
  unseal,
  writeConfig,
  type NoteConfig,
  type NoteStore,
} from "@/lib/note/store";
import { getRedis } from "@/lib/ti/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const LIST_TIMEOUT_MS = 20_000;

/** What the browser may know: which keys exist, never the keys. */
function view(config: NoteConfig, models?: string[]) {
  return {
    ais: PROVIDER_IDS.map((id) => ({ id, model: config.keys[id]?.model ?? null })),
    geminiPaid: config.geminiPaid,
    lead: config.lead,
    style: config.style,
    lessons: config.lessons,
    ...(models ? { models } : {}),
  };
}

interface Change {
  store: NoteStore;
  secret: string;
  config: NoteConfig;
  body: Record<string, unknown>;
}
type Result = { config: NoteConfig; models?: string[] } | Response;

function provider(body: Record<string, unknown>): ProviderId | null {
  return isProviderId(body.id) ? body.id : null;
}

async function setKey({ config, body, secret }: Change): Promise<Result> {
  const id = provider(body);
  const key = textField(body.key, 500);
  if (!id || !key || /\s/.test(key)) return refuse("bad_input", 400);
  if (id === "gemini" && !config.geminiPaid) return refuse("gemini_unpaid", 409);
  const models = await listModels(id, key, AbortSignal.timeout(LIST_TIMEOUT_MS));
  if (models.length === 0) return refuse("no_model", 409);
  const old = config.keys[id]?.model;
  const model = old && models.includes(old) ? old : models[0];
  return {
    config: {
      ...config,
      lead: config.lead ?? id,
      keys: { ...config.keys, [id]: { sealed: seal(key, secret), model } },
    },
    models,
  };
}

function removeKey({ config, body }: Change): Result {
  const id = provider(body);
  if (!id) return refuse("bad_input", 400);
  const keys = { ...config.keys };
  delete keys[id];
  return { config: { ...config, keys, lead: config.lead === id ? null : config.lead } };
}

async function models({ config, body, secret }: Change): Promise<Result> {
  const id = provider(body);
  const stored = id && config.keys[id];
  const key = stored && unseal(stored.sealed, secret);
  if (!id || !key) return refuse("bad_input", 400);
  return { config, models: await listModels(id, key, AbortSignal.timeout(LIST_TIMEOUT_MS)) };
}

function setModel({ config, body }: Change): Result {
  const id = provider(body);
  const model = textField(body.model, 120);
  const stored = id && config.keys[id];
  if (!id || !stored || !model) return refuse("bad_input", 400);
  return { config: { ...config, keys: { ...config.keys, [id]: { ...stored, model } } } };
}

function setLead({ config, body }: Change): Result {
  const id = provider(body);
  return id ? { config: { ...config, lead: id } } : refuse("bad_input", 400);
}

function setPaid({ config, body }: Change): Result {
  return { config: { ...config, geminiPaid: body.paid === true } };
}

function setStyle({ config, body }: Change): Result {
  const style = textField(body.style, STYLE_MAX);
  return style === null ? refuse("bad_input", 400) : { config: { ...config, style } };
}

function teach({ config, body }: Change): Result {
  const text = textField(body.text, LESSON_MAX);
  return text ? { config: addLesson(config, text) } : refuse("bad_input", 400);
}

function forget({ config, body }: Change): Result {
  return { config: { ...config, lessons: config.lessons.filter((l) => l.id !== body.lesson) } };
}

const ACTIONS = new Map<unknown, (change: Change) => Result | Promise<Result>>([
  ["key", setKey],
  ["remove-key", removeKey],
  ["models", models],
  ["model", setModel],
  ["lead", setLead],
  ["paid", setPaid],
  ["style", setStyle],
  ["teach", teach],
  ["forget", forget],
]);

async function open(): Promise<{ store: NoteStore; secret: string } | Response> {
  const caller = await noteCaller();
  if (caller instanceof Response) return caller;
  if (!caller.admin) return refuse("admin_only", 403);
  const store = getRedis();
  const secret = authSecret();
  return store && secret ? { store, secret } : refuse("no_store", 503);
}

export async function GET(): Promise<Response> {
  const opened = await open();
  if (opened instanceof Response) return opened;
  return Response.json(view(await readConfig(opened.store)));
}

export async function POST(request: NextRequest): Promise<Response> {
  const opened = await open();
  if (opened instanceof Response) return opened;
  const body = await readBody(request);
  const action = ACTIONS.get(body?.action);
  if (!body || !action) return refuse("bad_input", 400);

  const config = await readConfig(opened.store);
  try {
    const result = await action({ ...opened, config, body });
    if (result instanceof Response) return result;
    if (result.config !== config) await writeConfig(opened.store, result.config);
    return Response.json(view(result.config, result.models));
  } catch (err) {
    if (err instanceof AiError) return refuse(err.code, 502);
    console.error("[note] settings failed:", err instanceof Error ? err.message : "unknown");
    return refuse("failed", 500);
  }
}
