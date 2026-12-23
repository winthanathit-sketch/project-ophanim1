/**
 * One note from several AIs: each connected AI reads the event on its own, then
 * the lead checks the drafts against the data and writes the Thai and English
 * note. With one AI connected it writes the note directly.
 */
import { ask, AiError, type AiErrorCode, type ProviderId } from "./providers";
import { draftPrompt, finalPrompt, splitNote, type Guidance, type NoteInput } from "./prompts";
import type { Writer } from "./store";

const DRAFT_TIMEOUT_MS = 100_000;
const FINAL_TIMEOUT_MS = 170_000;

export type NoteEvent =
  | { type: "drafting"; ids: ProviderId[] }
  | { type: "draft"; id: ProviderId; error?: AiErrorCode }
  | { type: "writing"; id: ProviderId }
  | { type: "text"; th: string; en: string }
  | { type: "done"; th: string; en: string }
  | { type: "error"; code: AiErrorCode };

type Emit = (event: NoteEvent) => void;

const codeOf = (err: unknown): AiErrorCode => (err instanceof AiError ? err.code : "failed");

function limit(signal: AbortSignal, ms: number): AbortSignal {
  return AbortSignal.any([signal, AbortSignal.timeout(ms)]);
}

async function collectDrafts(
  ais: Writer[],
  prompt: string,
  signal: AbortSignal,
  emit: Emit,
): Promise<Map<ProviderId, string>> {
  const drafts = new Map<ProviderId, string>();
  emit({ type: "drafting", ids: ais.map((a) => a.id) });
  await Promise.all(
    ais.map(async ({ id, key, model }) => {
      try {
        drafts.set(id, await ask(id, { key, model, prompt, signal: limit(signal, DRAFT_TIMEOUT_MS) }));
        emit({ type: "draft", id });
      } catch (err) {
        emit({ type: "draft", id, error: codeOf(err) });
      }
    }),
  );
  return drafts;
}

/** `ais` is lead first. If the lead cannot finish, the next AI that drafted
 *  successfully takes over. */
export async function writeNote(
  ais: Writer[],
  input: NoteInput,
  guidance: Guidance,
  signal: AbortSignal,
  emit: Emit,
): Promise<void> {
  const drafts =
    ais.length > 1
      ? await collectDrafts(ais, draftPrompt(input, guidance), signal, emit)
      : new Map<ProviderId, string>();
  const able = drafts.size ? ais.filter((a) => drafts.has(a.id)) : ais.slice(0, 1);
  const prompt = finalPrompt(input, guidance, [...drafts.values()]);

  let code: AiErrorCode = "failed";
  for (const { id, key, model } of able.slice(0, 2)) {
    if (signal.aborted) return;
    emit({ type: "writing", id });
    try {
      const text = await ask(id, {
        key,
        model,
        prompt,
        signal: limit(signal, FINAL_TIMEOUT_MS),
        onText: (t) => emit({ type: "text", ...splitNote(t) }),
      });
      const note = splitNote(text);
      if (note.th && note.en) return emit({ type: "done", ...note });
      code = "failed";
    } catch (err) {
      code = codeOf(err);
    }
  }
  emit({ type: "error", code });
}
