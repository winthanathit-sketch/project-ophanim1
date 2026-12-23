import type { NextRequest } from "next/server";
import { authSecret } from "@/lib/auth-secret";
import { noteCaller, readBody, refuse, textField } from "@/lib/note/access";
import { learnPrompt, parseLearned, type LearnInput } from "@/lib/note/prompts";
import { ask, AiError } from "@/lib/note/providers";
import { readConfig, writers } from "@/lib/note/store";
import { overLimit } from "@/lib/rate-limit";
import { getRedis } from "@/lib/ti/cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

const NOTE_MAX = 40_000;
const PER_MINUTE = 6;

function readEdit(body: Record<string, unknown> | null): LearnInput | null {
  const fields = [body?.aiTh, body?.aiEn, body?.th, body?.en].map((v) => textField(v, NOTE_MAX));
  const [aiTh, aiEn, th, en] = fields;
  if (!aiTh || !aiEn || !th || !en) return null;
  if (aiTh !== th && aiEn !== en) return { aiTh, aiEn, th, en, edited: "both" };
  if (aiTh !== th) return { aiTh, aiEn, th, en, edited: "th" };
  return aiEn === en ? null : { aiTh, aiEn, th, en, edited: "en" };
}

/**
 * After a person edits a note: bring the other language in line, and propose
 * general rules. Nothing is stored here; the admin picks which rules to keep.
 */
export async function POST(request: NextRequest): Promise<Response> {
  const caller = await noteCaller();
  if (caller instanceof Response) return caller;

  const input = readEdit(await readBody(request));
  if (!input) return refuse("bad_input", 400);

  const store = getRedis();
  const secret = authSecret();
  if (!store || !secret) return refuse("no_store", 503);
  const { limited } = await overLimit(store, `learn:${caller.email}`, PER_MINUTE);
  if (limited) return refuse("rate_limited", 429);
  const config = await readConfig(store);
  const [lead] = writers(config, secret);
  if (!lead) return refuse("no_key", 409);

  try {
    const answer = await ask(lead.id, {
      key: lead.key,
      model: lead.model,
      prompt: learnPrompt(input, config.lessons.map((l) => l.text)),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(170_000)]),
    });
    const { th, en, edited } = input;
    const learned = parseLearned(answer);
    if (!learned || (edited !== "both" && !learned.synced)) return refuse("failed", 502);
    return Response.json({
      th: edited === "en" ? learned.synced : th,
      en: edited === "th" ? learned.synced : en,
      lessons: caller.admin ? learned.lessons : [],
    });
  } catch (err) {
    return refuse(err instanceof AiError ? err.code : "failed", 502);
  }
}
