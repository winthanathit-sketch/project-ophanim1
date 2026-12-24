import type { Metadata } from "next";
import { cookies } from "next/headers";
import { auth } from "@/auth";
import { NoteBrain } from "@/components/NoteBrain";
import { adminEmail, isAdmin } from "@/lib/auth-access";
import { langFrom } from "@/lib/i18n/lang";

export const metadata: Metadata = {
  title: "AI brain · Check",
};

/** How good the note AI is today, measured when the page opens. */
export default async function BrainPage() {
  const dev = process.env.NODE_ENV === "development";
  const [jar, session] = await Promise.all([cookies(), dev ? null : auth()]);
  const admin = dev || isAdmin(session?.user?.email, adminEmail());
  return <NoteBrain lang={langFrom(jar.get("lang")?.value)} admin={admin} />;
}
