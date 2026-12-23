import type { NextRequest } from "next/server";
import { noteCaller, readBody, refuse, textField, type Caller } from "@/lib/note/access";
import { deleteNote, listSaved, saveNote, type NoteStore } from "@/lib/note/store";
import { getRedis } from "@/lib/ti/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOTE_MAX = 40_000;

/** Every handler works on the caller's own list and nobody else's. */
async function open(): Promise<{ store: NoteStore; caller: Caller } | Response> {
  const caller = await noteCaller();
  if (caller instanceof Response) return caller;
  const store = getRedis();
  return store ? { store, caller } : refuse("no_store", 503);
}

export async function GET(): Promise<Response> {
  const opened = await open();
  if (opened instanceof Response) return opened;
  return Response.json({ notes: await listSaved(opened.store, opened.caller.email) });
}

export async function POST(request: NextRequest): Promise<Response> {
  const opened = await open();
  if (opened instanceof Response) return opened;
  const body = await readBody(request);
  const th = textField(body?.th, NOTE_MAX);
  const en = textField(body?.en, NOTE_MAX);
  const caseId = textField(body?.caseId, 200);
  if (!th || !en || caseId === null) return refuse("bad_input", 400);
  const id = textField(body?.id, 64) ?? undefined;
  const saved = await saveNote(opened.store, opened.caller.email, { id, th, en, caseId });
  return saved ? Response.json({ note: saved }) : refuse("not_saved", 409);
}

export async function DELETE(request: NextRequest): Promise<Response> {
  const opened = await open();
  if (opened instanceof Response) return opened;
  const id = textField((await readBody(request))?.id, 64);
  if (!id) return refuse("bad_input", 400);
  await deleteNote(opened.store, opened.caller.email, id);
  return Response.json({ ok: true });
}
