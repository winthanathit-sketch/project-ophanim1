import { redirect } from "next/navigation";
import { requireSession } from "@/lib/require-session";

/** Recheck the allowlist before server-rendered pages or their metadata read data. */
export async function requirePageSession(): Promise<void> {
  if (await requireSession()) redirect("/sign-in");
}
