import type { Metadata } from "next";
import { cookies } from "next/headers";
import { NoteTalk } from "@/components/NoteTalk";
import { langFrom } from "@/lib/i18n/lang";

export const metadata: Metadata = {
  title: "Claude and GPT · Check",
};

/** The conversation between the AI's two teachers. */
export default async function TalkPage() {
  return <NoteTalk lang={langFrom((await cookies()).get("lang")?.value)} />;
}
