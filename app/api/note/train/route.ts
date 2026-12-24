import type { NextRequest } from "next/server";
import { openNote, readBody, refuse } from "@/lib/note/access";
import { askGemini, geminiFailure, readGemini, unseal } from "@/lib/note/gemini";
import { orderById } from "@/lib/note/orders";
import { addWaiting, markDone, readDone, readTeam, readWaiting, type NoteStore } from "@/lib/note/store";
import { judge, readLesson, scenarioById, trainingPrompt } from "@/lib/note/trainer";
import { overLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const PER_MINUTE = 10;

const progress = async (store: NoteStore) => ({ waiting: await readWaiting(store), done: await readDone(store) });

/** What waits for the admin, and how far the orders have come. */
export async function GET(): Promise<Response> {
  const opened = await openNote(true);
  return opened instanceof Response ? opened : Response.json(await progress(opened.store));
}

/**
 * Run one lesson: Gemini makes up examples of one scenario, and what passes the
 * check waits for the admin. The body carries only the id of a scenario or of
 * an order in git, so nothing a person typed can reach a free key.
 */
export async function POST(request: NextRequest): Promise<Response> {
  const opened = await openNote(true);
  if (opened instanceof Response) return opened;
  const { caller, store, secret } = opened;
  const body = await readBody(request);
  const order = orderById(body?.order);
  const scenario = scenarioById(order?.scenario ?? body?.scenario);
  if (!scenario) return refuse("bad_input", 400);
  const config = await readGemini(store);
  const key = config && unseal(config.sealed, secret);
  if (!config || !key) return refuse("no_key", 409);
  const { limited } = await overLimit(store, `train:${caller.email}`, PER_MINUTE);
  if (limited) return refuse("rate_limited", 429);

  // Used only to check the answer here. Gemini is told what git already says and
  // nothing from the site, since older team phrases may have been typed by hand.
  const learned = [...((await readTeam(store)).phrases ?? []), ...(await readWaiting(store))];
  try {
    const lesson = readLesson(await askGemini(key, config.model, trainingPrompt(scenario, scenario.find, order)));
    if (!lesson) return refuse("bad_answer", 502);
    const result = judge(scenario.id, lesson, learned);
    await addWaiting(store, scenario.id, result.learned);
    if (order) await markDone(store, order.id);
    return Response.json({ kept: result.learned.length, rejected: result.rejected, ...(await progress(store)) });
  } catch (err) {
    return geminiFailure(err);
  }
}
