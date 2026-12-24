import type { Metadata } from "next";
import { cookies } from "next/headers";
import { NoteBrain } from "@/components/NoteBrain";
import { langFrom } from "@/lib/i18n/lang";

export const metadata: Metadata = {
  title: "AI brain · Check",
};

/** How good the note AI is today, measured when the page opens. */
export default async function BrainPage() {
  return <NoteBrain lang={langFrom((await cookies()).get("lang")?.value)} />;
}
