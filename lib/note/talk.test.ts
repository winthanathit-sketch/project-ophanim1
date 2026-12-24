import { afterEach, expect, it, vi } from "vitest";
import { loadTalk, plain, readTalk } from "./talk";

const comment = (id: number, login: string | null, body: string | null, url = "https://github.com/o/r/pull/7#c") => ({
  id, body, created_at: `2026-12-24T04:0${id}:00Z`, html_url: url, user: login === null ? null : { login },
});
const OWNER = "winthanathit-sketch";
const BOT = "chatgpt-codex-connector[bot]";

afterEach(() => vi.unstubAllGlobals());

it("tells who is speaking, and does not guess when a message is unsigned", () => {
  const talk = readTalk([
    comment(1, OWNER, "@codex review\n\n**ข้อความจาก Claude ถึง GPT:** hello"),
    comment(2, OWNER, "@claude ผม (GPT) ตรวจแล้ว"),
    comment(3, BOT, "**P1** Keep changes"),
    comment(4, OWNER, "@claude please look"),
    comment(5, "claude[bot]", "Done"),
    comment(6, null, "hi"),
  ]);
  expect(talk.map((m) => [m.id, m.who])).toEqual([[6, "account"], [5, "claude"], [4, "account"], [3, "gpt"], [2, "gpt"], [1, "claude"]]);
  expect(talk[5]).toMatchObject({ pr: 7, text: "ข้อความจาก Claude ถึง GPT: hello", cut: false });
});

it("leaves out machine notices, empty comments and anything not in a pull request", () => {
  expect(
    readTalk([
      comment(1, "vercel[bot]", "deployed"),
      comment(2, "claude[bot]", "**Claude encountered an error** view job"),
      comment(3, BOT, "<!-- codex-pull-request-review-summary -->x"),
      comment(4, OWNER, null),
      comment(5, OWNER, "x", "https://github.com/o/r/issues/7"),
      comment(6, OWNER, "x", "javascript:alert(1)//pull/7"),
    ]),
  ).toEqual([]);
});

it("shows plain text and says when it was cut", () => {
  expect(plain('<sub>![P1 Badge](https://x/y)</sub> **Fix**<!-- hidden -->\n\n\n\n<img src=x onerror="a()">now')).toBe("P1 Fix\n\nnow");
  expect(readTalk([comment(1, OWNER, "a".repeat(2001))])[0]).toMatchObject({ cut: true, text: "a".repeat(2000) });
});

it("reads both kinds of comment, and sends a token only when there is one", async () => {
  const get = vi.fn(async (url: string, ...rest: { headers: Record<string, string> }[]) =>
    Response.json(rest.length === 1 && url.includes("/issues/") ? [comment(1, OWNER, "one")] : [comment(2, BOT, "two")]));
  vi.stubGlobal("fetch", get);
  expect((await loadTalk(""))?.map((m) => m.text)).toEqual(["two", "one"]);
  expect(get.mock.calls[0][1].headers).not.toHaveProperty("authorization");
  await loadTalk("t");
  expect(get.mock.calls[2][1].headers.authorization).toBe("Bearer t");
});

it("answers null when GitHub refuses or cannot be reached", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", async () => new Response("", { status: 403 }));
  expect(await loadTalk()).toBeNull();
  vi.stubGlobal("fetch", async () => Promise.reject("down"));
  expect(await loadTalk()).toBeNull();
});
