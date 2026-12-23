import type { Metadata } from "next";
import { cookies } from "next/headers";
import { auth } from "@/auth";
import { NoteWriter } from "@/components/NoteWriter";
import { adminEmail, isAdmin } from "@/lib/auth-access";
import { langFrom } from "@/lib/i18n/lang";

export const metadata: Metadata = {
  title: "Analyst note · Check",
};

/** The analyst note writer, a companion to the indicator checks. */
export default async function NotePage() {
  const dev = process.env.NODE_ENV === "development";
  const [jar, session] = await Promise.all([cookies(), dev ? null : auth()]);
  const admin = dev || isAdmin(session?.user?.email, adminEmail());
  return <NoteWriter lang={langFrom(jar.get("lang")?.value)} admin={admin} />;
}
