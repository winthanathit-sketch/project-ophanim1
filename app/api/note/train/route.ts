import type { NextRequest } from "next/server";
import { openNote, readBody, refuse } from "@/lib/note/access";
import { askGemini, geminiFailure, readGemini, unseal } from "@/lib/note/gemini";
import { keepOffered, readTeam } from "@/lib/note/store";
import { readLesson, scenarioById, trainingPrompt } from "@/lib/note/trainer";
import { overLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const PER_MINUTE = 10;

/**
 * Ask Gemini for made-up examples of one scenario. The body carries only the
 * scenario's id, so nothing a person typed can reach a free key.
 */
export async function POST(request: NextRequest): Promise<Response> {
  const opened = await openNote(true);
  if (opened instanceof Response) return opened;
  const { caller, store, secret } = opened;
  const scenario = scenarioById((await readBody(request))?.scenario);
  if (!scenario) return refuse("bad_input", 400);
  const config = await readGemini(store);
  const key = config && unseal(config.sealed, secret);
  if (!config || !key) return refuse("no_key", 409);
  const { limited } = await overLimit(store, `train:${caller.email}`, PER_MINUTE);
  if (limited) return refuse("rate_limited", 429);

  const taught = ((await readTeam(store)).phrases ?? []).filter((p) => p.scenario === scenario.id);
  try {
    const answer = await askGemini(key, config.model, trainingPrompt(scenario, [...scenario.find, ...taught.map((p) => p.find)]));
    const lesson = readLesson(answer);
    if (!lesson) return refuse("bad_answer", 502);
    await keepOffered(store, scenario.id, lesson.phrases);
    return Response.json(lesson);
  } catch (err) {
    return geminiFailure(err);
  }
}
