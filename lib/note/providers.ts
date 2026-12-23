/**
 * The three AI providers that write notes, behind one streaming call.
 *
 * Runs on the server only, with keys the admin saved (see store.ts). Errors are
 * reduced to a code: a provider's own message about a bad key can quote part of
 * the key, so it is never passed on.
 */
export const PROVIDER_IDS = ["gemini", "gpt", "claude"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export type AiErrorCode = "bad_key" | "rate_limited" | "timeout" | "unreachable" | "failed" | "too_long";

export class AiError extends Error {
  constructor(readonly code: AiErrorCode) {
    super(code);
    this.name = "AiError";
  }
}

interface Piece {
  text?: string;
  cut?: boolean;
  failed?: boolean;
}

interface Provider {
  base: string;
  headers(key: string): Record<string, string>;
  listPath: string;
  models(body: unknown): string[];
  preferred: RegExp;
  request(model: string, prompt: string): { path: string; body: unknown };
  read(event: unknown): Piece;
}

interface GeminiEvent {
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
}
interface GptEvent {
  type?: string;
  delta?: string;
}
interface ClaudeEvent {
  type?: string;
  delta?: { text?: string; stop_reason?: string };
}

const NOT_TEXT =
  /image|tts|audio|live|realtime|transcribe|search|instruct|embedding|codex|robotics|computer/;

const PROVIDERS: Record<ProviderId, Provider> = {
  gemini: {
    base: "https://generativelanguage.googleapis.com/v1beta/",
    headers: (key) => ({ "x-goog-api-key": key }),
    listPath: "models?pageSize=1000",
    models: (body) =>
      ((body as { models?: { name: string; supportedGenerationMethods?: string[] }[] }).models ?? [])
        .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
        .map((m) => m.name.replace("models/", ""))
        .filter((m) => m.startsWith("gemini") && !NOT_TEXT.test(m)),
    preferred: /^gemini-flash-latest$/,
    request: (model, prompt) => ({
      path: `models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
      body: { contents: [{ role: "user", parts: [{ text: prompt }] }] },
    }),
    read: (event) => {
      const candidate = (event as GeminiEvent).candidates?.[0];
      const parts = candidate?.content?.parts ?? [];
      return {
        text: parts.filter((p) => !p.thought).map((p) => p.text ?? "").join(""),
        cut: candidate?.finishReason === "MAX_TOKENS",
      };
    },
  },
  gpt: {
    base: "https://api.openai.com/v1/",
    headers: (key) => ({ authorization: `Bearer ${key}` }),
    listPath: "models",
    models: (body) =>
      [...((body as { data?: { id: string; created: number }[] }).data ?? [])]
        .sort((a, b) => b.created - a.created)
        .map((m) => m.id)
        .filter((m) => /^(?:gpt|o\d|chatgpt)/.test(m) && !NOT_TEXT.test(m)),
    preferred: /^gpt-[\d.]+$/,
    // store:false keeps OpenAI from saving the response for later retrieval.
    request: (model, prompt) => ({
      path: "responses",
      body: { model, input: prompt, stream: true, store: false },
    }),
    read: (event) => {
      const { type, delta } = event as GptEvent;
      return {
        text: type === "response.output_text.delta" ? delta : "",
        cut: type === "response.incomplete",
        failed: type === "error" || type === "response.failed",
      };
    },
  },
  claude: {
    base: "https://api.anthropic.com/v1/",
    headers: (key) => ({ "x-api-key": key, "anthropic-version": "2023-06-01" }),
    listPath: "models?limit=100",
    models: (body) => ((body as { data?: { id: string }[] }).data ?? []).map((m) => m.id),
    preferred: /sonnet/,
    request: (model, prompt) => ({
      path: "messages",
      body: { model, max_tokens: 16000, stream: true, messages: [{ role: "user", content: prompt }] },
    }),
    read: (event) => {
      const { type, delta } = event as ClaudeEvent;
      return {
        text: type === "content_block_delta" ? delta?.text : "",
        cut: delta?.stop_reason === "max_tokens",
        failed: type === "error",
      };
    },
  },
};

export function isProviderId(value: unknown): value is ProviderId {
  return PROVIDER_IDS.includes(value as ProviderId);
}

async function errorFor(res: Response): Promise<AiError> {
  const text = await res.text().catch(() => "");
  if (res.status === 401 || res.status === 403 || /api key/i.test(text)) return new AiError("bad_key");
  if (res.status === 429) return new AiError("rate_limited");
  return new AiError("failed");
}

function networkError(err: unknown): AiError {
  if (err instanceof AiError) return err;
  const name = err instanceof Error ? err.name : "";
  return new AiError(name === "TimeoutError" || name === "AbortError" ? "timeout" : "unreachable");
}

async function send(
  provider: Provider,
  key: string,
  path: string,
  signal: AbortSignal,
  body?: unknown,
): Promise<Response> {
  const res = await fetch(provider.base + path, {
    method: body ? "POST" : "GET",
    headers: { ...provider.headers(key), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  });
  if (!res.ok) throw await errorFor(res);
  return res;
}

/** The text models a key can use, with the suggested one first. */
export async function listModels(id: ProviderId, key: string, signal: AbortSignal): Promise<string[]> {
  const provider = PROVIDERS[id];
  try {
    const res = await send(provider, key, provider.listPath, signal);
    const models = provider.models(await res.json());
    const best = models.find((m) => provider.preferred.test(m));
    return best ? [best, ...models.filter((m) => m !== best)] : models;
  } catch (err) {
    throw networkError(err);
  }
}

async function* sseEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    buffer += done ? "\n" : decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (data && data !== "[DONE]") yield JSON.parse(data);
    }
    if (done) return;
  }
}

export interface AskOptions {
  key: string;
  model: string;
  prompt: string;
  signal: AbortSignal;
  /** Called with the whole answer so far. */
  onText?: (text: string) => void;
}

/** Ask one provider and return its full answer. Throws an AiError. */
export async function ask(id: ProviderId, options: AskOptions): Promise<string> {
  const provider = PROVIDERS[id];
  const { path, body } = provider.request(options.model, options.prompt);
  let text = "";
  try {
    const res = await send(provider, options.key, path, options.signal, body);
    for await (const event of sseEvents(res.body!)) {
      const piece = provider.read(event);
      if (piece.failed) throw new AiError("failed");
      if (piece.cut) throw new AiError("too_long");
      if (piece.text) {
        text += piece.text;
        options.onText?.(text);
      }
    }
  } catch (err) {
    throw networkError(err);
  }
  if (!text.trim()) throw new AiError("failed");
  return text;
}
