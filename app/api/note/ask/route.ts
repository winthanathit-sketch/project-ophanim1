import type { NextRequest } from "next/server";
import { openNote, readBody, refuse, textField } from "@/lib/note/access";
import { askPrompt, QUESTION_MAX, readReply } from "@/lib/note/ask";
import { askGemini, geminiFailure, readGemini, unseal } from "@/lib/note/gemini";
import { redactSecrets } from "@/lib/note/mask";
import { overLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const PER_MINUTE = 6;

/** Ask Gemini a security question. Nothing asked or answered is stored. */
export async function POST(request: NextRequest): Promise<Response> {
  const opened = await openNote(false);
  if (opened instanceof Response) return opened;
  const { caller, store, secret } = opened;
  const question = textField((await readBody(request))?.question, QUESTION_MAX);
  if (!question) return refuse("bad_input", 400);
  const config = await readGemini(store);
  const key = config && unseal(config.sealed, secret);
  if (!config || !key) return refuse("no_key", 409);
  // Rule 1: nothing typed here may train any AI, and Google may use what an
  // unpaid key sends to improve its models.
  if (config.paid !== true) return refuse("gemini_unpaid", 409);
  const { limited } = await overLimit(store, `ask:${caller.email}`, PER_MINUTE);
  if (limited) return refuse("rate_limited", 429);
  try {
    const reply = readReply(await askGemini(key, config.model, askPrompt(redactSecrets(question))));
    if (!reply) return refuse("bad_answer", 502);
    return "refused" in reply ? refuse(reply.refused, 422) : Response.json(reply);
  } catch (err) {
    return geminiFailure(err);
  }
}
