import { noteCaller, refuse } from "@/lib/note/access";
import { loadTalk } from "@/lib/note/talk";

export const runtime = "nodejs";

/** What Claude and GPT said to each other, from the public pull requests. */
export async function GET(): Promise<Response> {
  const caller = await noteCaller();
  if (caller instanceof Response) return caller;
  const messages = await loadTalk();
  return messages ? Response.json({ messages }) : refuse("no_github", 502);
}
