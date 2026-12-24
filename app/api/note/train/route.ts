import type { NextRequest } from "next/server";
import { openNote, readBody, refuse } from "@/lib/note/access";
import { askGemini, geminiFailure, readGemini, unseal } from "@/lib/note/gemini";
import { readTeam } from "@/lib/note/store";
import { readLesson, scenarioById, trainingPrompt } from "@/lib/note/trainer";
import { overLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const PER_MINUTE = 10;

/**
 * Ask Gemini for synthetic examples of one scenario and numeric training pass.
 * The request cannot carry a log, note, IOC, password, or customer text.
 */
export async function POST(request: NextRequest): Promise<Response> {
  const opened = await openNote(true);
  if (opened instanceof Response) return opened;
  const { caller, store, secret } = opened;
  const body = await readBody(request);
  const scenario = scenarioById(body?.scenario);
  const round = body?.round === undefined ? 1 : body.round;
  if (!scenario || (round !== 1 && round !== 2)) return refuse("bad_input", 400);
  const config = await readGemini(store);
  const key = config && unseal(config.sealed, secret);
  if (!config || !key) return refuse("no_key", 409);
  const { limited } = await overLimit(store, `train:${caller.email}`, PER_MINUTE);
  if (limited) return refuse("rate_limited", 429);

  const taught = ((await readTeam(store)).phrases ?? []).filter((p) => p.scenario === scenario.id);
  try {
    const answer = await askGemini(key, config.model, trainingPrompt(scenario, [...scenario.find, ...taught.map((p) => p.find)], round));
    const lesson = readLesson(answer);
    return lesson ? Response.json(lesson) : refuse("bad_answer", 502);
  } catch (err) {
    return geminiFailure(err);
  }
}
