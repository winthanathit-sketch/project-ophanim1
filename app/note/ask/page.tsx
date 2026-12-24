import type { Metadata } from "next";
import { cookies } from "next/headers";
import { NoteAsk } from "@/components/NoteAsk";
import { langFrom } from "@/lib/i18n/lang";

export const metadata: Metadata = {
  title: "Ask security · Check",
};

/** Questions and answers about cyber security only. */
export default async function AskPage() {
  return <NoteAsk lang={langFrom((await cookies()).get("lang")?.value)} />;
}
