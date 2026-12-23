import { afterEach, describe, expect, it, vi } from "vitest";
import { ask, isProviderId, listModels, type ProviderId } from "./providers";

const signal = new AbortController().signal;
const sse = (...events: unknown[]) =>
  new Response(events.map((e) => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`).join(""));
const run = (id: ProviderId, onText?: (t: string) => void) =>
  ask(id, { key: "K", model: "m", prompt: "P", signal, onText });
const stub = (fn: () => Promise<Response>) => {
  const mock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(fn);
  vi.stubGlobal("fetch", mock);
  return mock;
};

afterEach(() => vi.unstubAllGlobals());

describe("ask", () => {
  it("streams each provider's text", async () => {
    stub(async () =>
      sse(
        { candidates: [{ content: { parts: [{ text: "think", thought: true }, { text: "a" }, {}] } }] },
        { candidates: [{ content: { parts: [{ text: "b" }] } }] },
        {},
      ),
    );
    const seen: string[] = [];
    expect(await run("gemini", (t) => seen.push(t))).toBe("ab");
    expect(seen).toEqual(["a", "ab"]);

    const gpt = stub(async () => sse({ type: "response.output_text.delta", delta: "g" }, { type: "x" }, "[DONE]"));
    expect(await run("gpt")).toBe("g");
    expect(JSON.parse(gpt.mock.calls[0][1].body as string)).toMatchObject({ store: false });

    stub(async () => sse({ type: "message_start" }, { type: "content_block_delta", delta: { text: "c" } }));
    expect(await run("claude")).toBe("c");
  });

  it.each([
    [401, "", "bad_key"],
    [400, "API key not valid", "bad_key"],
    [429, "", "rate_limited"],
    [500, "", "failed"],
  ])("turns HTTP %i %s into %s", async (status, body, code) => {
    stub(async () => new Response(body, { status }));
    await expect(run("gpt")).rejects.toMatchObject({ code });
  });

  it("reports cut, failed, empty, late and unreachable answers", async () => {
    stub(async () => sse({ type: "message_delta", delta: { stop_reason: "max_tokens" } }));
    await expect(run("claude")).rejects.toMatchObject({ code: "too_long" });
    stub(async () => sse({ type: "error" }));
    await expect(run("gpt")).rejects.toMatchObject({ code: "failed" });
    stub(async () => sse());
    await expect(run("gemini")).rejects.toMatchObject({ code: "failed" });
    stub(() => Promise.reject(new DOMException("late", "TimeoutError")));
    await expect(run("gemini")).rejects.toMatchObject({ code: "timeout" });
    stub(() => Promise.reject("down"));
    await expect(run("gemini")).rejects.toMatchObject({ code: "unreachable" });
    stub(async () => ({ ok: false, status: 500, text: () => Promise.reject(new Error("x")) }) as unknown as Response);
    await expect(run("gemini")).rejects.toMatchObject({ code: "failed" });
  });
});

describe("listModels", () => {
  it("keeps text models and suggests one first", async () => {
    const can = { supportedGenerationMethods: ["generateContent"] };
    stub(async () =>
      Response.json({
        models: [
          { name: "models/gemini-9-pro", ...can },
          { name: "models/gemini-flash-latest", ...can },
          { name: "models/gemini-9-image", ...can },
          { name: "models/other" },
        ],
      }),
    );
    expect(await listModels("gemini", "K", signal)).toEqual(["gemini-flash-latest", "gemini-9-pro"]);
    stub(async () =>
      Response.json({ data: [{ id: "gpt-8-mini", created: 1 }, { id: "gpt-9", created: 2 }, { id: "whisper", created: 3 }] }),
    );
    expect(await listModels("gpt", "K", signal)).toEqual(["gpt-9", "gpt-8-mini"]);
    stub(async () => Response.json({ data: [{ id: "claude-x" }] }));
    expect(await listModels("claude", "K", signal)).toEqual(["claude-x"]);
  });

  it("copes with an empty list and a bad key", async () => {
    stub(async () => Response.json({}));
    for (const id of ["gemini", "gpt", "claude"] as const) {
      expect(await listModels(id, "K", signal)).toEqual([]);
    }
    stub(async () => new Response("", { status: 403 }));
    await expect(listModels("gpt", "K", signal)).rejects.toMatchObject({ code: "bad_key" });
  });
});

it("knows its providers", () => {
  expect(isProviderId("gpt")).toBe(true);
  expect(isProviderId("x")).toBe(false);
});
