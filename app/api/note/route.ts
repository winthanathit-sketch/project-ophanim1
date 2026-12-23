import type { NextRequest } from "next/server";
import { authSecret } from "@/lib/auth-secret";
import { noteCaller, readBody, refuse, textField } from "@/lib/note/access";
import { redactSecrets } from "@/lib/note/mask";
import type { NoteInput } from "@/lib/note/prompts";
import { readConfig, writers } from "@/lib/note/store";
import { writeNote, type NoteEvent } from "@/lib/note/write";
import { overLimit } from "@/lib/rate-limit";
import { getRedis } from "@/lib/ti/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Drafts, then the final note, each a slow model answer.
export const maxDuration = 300;

const LOG_MAX = 100_000;
/** Each note is up to four paid model calls. */
const NOTES_PER_MINUTE = 6;

function readInput(body: Record<string, unknown> | null): NoteInput | null {
  const log = textField(body?.log, LOG_MAX);
  const counts = textField(body?.counts, 20_000);
  const caseId = textField(body?.caseId, 200);
  const analyst = textField(body?.analyst, 200);
  if (!log || counts === null || caseId === null || analyst === null) return null;
  const now = new Date().toLocaleString("en-GB", {
    timeZone: "Asia/Bangkok",
    dateStyle: "short",
    timeStyle: "short",
  });
  // The browser has already masked this; a secret is cut again in case not.
  return { log: redactSecrets(log), counts: redactSecrets(counts), caseId, analyst, now };
}

/** Write a note. Streams NDJSON `NoteEvent`s. */
export async function POST(request: NextRequest): Promise<Response> {
  const caller = await noteCaller();
  if (caller instanceof Response) return caller;

  const input = readInput(await readBody(request));
  if (!input) return refuse("bad_input", 400);

  const store = getRedis();
  const secret = authSecret();
  if (!store || !secret) return refuse("no_store", 503);
  const { limited } = await overLimit(store, `note:${caller.email}`, NOTES_PER_MINUTE);
  if (limited) return refuse("rate_limited", 429);

  const config = await readConfig(store);
  const ais = writers(config, secret);
  if (ais.length === 0) return refuse("no_key", 409);
  const guidance = { style: config.style, lessons: config.lessons.map((l) => l.text) };

  const stop = new AbortController();
  const signal = AbortSignal.any([request.signal, stop.signal]);
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: NoteEvent) => {
        if (!signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      await writeNote(ais, input, guidance, signal, emit);
      if (!signal.aborted) controller.close();
    },
    cancel: () => stop.abort(),
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
