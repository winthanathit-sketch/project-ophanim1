import type { NextRequest } from "next/server";
import { noteCaller, readBody, refuse, textField } from "@/lib/note/access";
import { SEVERITIES, type Severity } from "@/lib/note/engine";
import { addPhrases, addRule, addWording, forget, readTeam, takeWaiting, type NoteStore } from "@/lib/note/store";
import { getRedis } from "@/lib/ti/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TEXT_MAX = 500;

type Body = Record<string, unknown>;

/** The team's rules and wording, which every signed-in person's notes use. */
export async function GET(): Promise<Response> {
  const caller = await noteCaller();
  if (caller instanceof Response) return caller;
  const store = getRedis();
  return store ? Response.json(await readTeam(store)) : refuse("no_store", 503);
}

async function teachRule(store: NoteStore, body: Body): Promise<Response> {
  const [find, th, en] = [body.find, body.th, body.en].map((v) => textField(v, TEXT_MAX));
  const severity = body.severity === "" || SEVERITIES.includes(body.severity as Severity);
  const does = th || en || body.severity;
  if (!find || th === null || en === null || !severity || !does) return refuse("bad_input", 400);
  return Response.json(await addRule(store, { find, th, en, severity: body.severity as Severity | "" }));
}

async function teachWording(store: NoteStore, body: Body): Promise<Response> {
  const from = textField(body.from, TEXT_MAX);
  const to = textField(body.to, TEXT_MAX);
  // A short "from" would rewrite parts of unrelated words.
  if (!from || from.length < 4 || !to) return refuse("bad_input", 400);
  return Response.json(await addWording(store, { from, to }));
}

/** Accept or drop phrases on the waiting list. Only ids come in, never text. */
async function decidePhrases(store: NoteStore, body: Body): Promise<Response> {
  const ids = Array.isArray(body.ids) ? body.ids.filter((v): v is string => typeof v === "string") : [];
  const taken = await takeWaiting(store, ids);
  if (taken.length === 0) return refuse("not_from_training", 409);
  if (body.accept !== true) return Response.json(await readTeam(store));
  return Response.json(await addPhrases(store, taken.map(({ scenario, find }) => ({ scenario, find }))));
}

/** Teach a rule or a wording. Admin only, since it changes everyone's notes. */
export async function POST(request: NextRequest): Promise<Response> {
  const caller = await noteCaller();
  if (caller instanceof Response) return caller;
  if (!caller.admin) return refuse("admin_only", 403);
  const store = getRedis();
  if (!store) return refuse("no_store", 503);
  const body = await readBody(request);
  if (body?.kind === "rule") return teachRule(store, body);
  if (body?.kind === "phrases") return decidePhrases(store, body);
  if (body?.kind === "wording") return teachWording(store, body);
  return refuse("bad_input", 400);
}

export async function DELETE(request: NextRequest): Promise<Response> {
  const caller = await noteCaller();
  if (caller instanceof Response) return caller;
  if (!caller.admin) return refuse("admin_only", 403);
  const store = getRedis();
  if (!store) return refuse("no_store", 503);
  const id = textField((await readBody(request))?.id, 64);
  return id ? Response.json(await forget(store, id)) : refuse("bad_input", 400);
}
