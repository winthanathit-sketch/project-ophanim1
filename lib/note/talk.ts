/**
 * What Claude and GPT say to each other about the note AI. They talk in the
 * comments of this project's public pull requests, and this only reads them.
 * Nothing from the site is sent, and nothing read here is used for training.
 */
const REPO = "winthanathit-sketch/project-ophanim1";
/** GitHub allows 60 requests an hour without a token, and a look costs two. */
const FRESH_S = 150;
const FRESH_WITH_TOKEN_S = 50;
const TEXT_MAX = 2000;
const SHOWN = 60;

/** Both post through the owner's account, so an unsigned message is only
 *  known to come from that account. */
export type Speaker = "claude" | "gpt" | "account";

export interface TalkMessage {
  id: number;
  who: Speaker;
  at: string;
  /** Number of the pull request it is in. */
  pr: number;
  text: string;
  /** The text was cut; the rest is on GitHub. */
  cut: boolean;
  url: string;
}

interface Comment {
  id: number;
  body: string | null;
  created_at: string;
  html_url: string;
  user: { login: string } | null;
}

const CODEX = "chatgpt-codex-connector[bot]";
const BY_CLAUDE = /(?:ข้อความ)?จาก Claude/;
const BY_GPT = /จากฝั่ง GPT|\(GPT\)|จาก GPT|GPT จัด/;
/** Machine notices, which say nothing to the other side. */
const NOTICE = /^(?:<!-- codex-pull-request-review-summary|\*\*Claude encountered an error|\[vc\]:|Starting coding tasks from PR comments)/;

function speaker(login: string, body: string): Speaker {
  if (login === CODEX) return "gpt";
  if (login === "claude[bot]" || BY_CLAUDE.test(body)) return "claude";
  return BY_GPT.test(body) ? "gpt" : "account";
}

/** The comment as plain text: no markup, badges or hidden notes. */
export function plain(body: string): string {
  return body
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/!\[([^\]]*?)(?: Badge)?\]\([^)]*\)/g, "$1")
    .replace(/^Useful\? React with .*$/m, "")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/^\s*@(?:codex review|claude)\b/i, "")
    .replace(/\*\*/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The conversation, newest first. */
export function readTalk(comments: Comment[]): TalkMessage[] {
  const messages = comments.flatMap((c): TalkMessage[] => {
    const body = c.body ?? "";
    const pr = Number(/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/(\d+)/.exec(c.html_url)?.[1]);
    const login = c.user?.login ?? "";
    const text = plain(body);
    if (!pr || !text || login === "vercel[bot]" || NOTICE.test(body)) return [];
    return [{ id: c.id, who: speaker(login, body), at: c.created_at, pr, text: text.slice(0, TEXT_MAX), cut: text.length > TEXT_MAX, url: c.html_url }];
  });
  return messages.sort((a, b) => b.at.localeCompare(a.at)).slice(0, SHOWN);
}

/** Read the latest comments, or null when GitHub does not answer. */
export async function loadTalk(token = process.env.NOTE_GITHUB_TOKEN): Promise<TalkMessage[] | null> {
  const list = async (kind: "issues" | "pulls"): Promise<Comment[]> => {
    const res = await fetch(`https://api.github.com/repos/${REPO}/${kind}/comments?sort=created&direction=desc&per_page=100`, {
      headers: { accept: "application/vnd.github+json", "user-agent": "check-note", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(10_000),
      next: { revalidate: token ? FRESH_WITH_TOKEN_S : FRESH_S },
    });
    if (!res.ok) throw new Error(`github ${res.status}`);
    return (await res.json()) as Comment[];
  };
  try {
    return readTalk((await Promise.all([list("issues"), list("pulls")])).flat());
  } catch (err) {
    console.error("[note] talk:", err instanceof Error ? err.message : "unknown");
    return null;
  }
}
