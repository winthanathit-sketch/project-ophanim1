"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import {
  adminEmail,
  approveEmail,
  isAdmin,
  logAudit,
  normalizeGmail,
  rejectEmail,
  revokeEmail,
  type AuditEntry,
} from "@/lib/auth-access";
import { getRedis } from "@/lib/ti/cache";

// Server actions are public endpoints, so each one checks for the admin itself
// rather than trusting that only the admin page can call it.
async function adminStore() {
  const session = await auth();
  const by = session?.user?.email ?? "";
  if (!isAdmin(by, adminEmail())) {
    throw new Error("Forbidden");
  }
  const store = getRedis();
  if (!store) throw new Error("Redis is not configured");
  return { store, by };
}

async function act(
  formData: FormData,
  action: AuditEntry["action"],
  run: (store: NonNullable<ReturnType<typeof getRedis>>, email: unknown) => Promise<unknown>,
) {
  const { store, by } = await adminStore();
  const raw = formData.get("email");
  await run(store, raw);
  const email = normalizeGmail(raw);
  if (email) await logAudit(store, { at: new Date().toISOString(), by, action, email });
  revalidatePath("/admin");
  redirect("/admin");
}

export async function approveAction(formData: FormData) {
  await act(formData, "approve", approveEmail);
}

export async function revokeAction(formData: FormData) {
  await act(formData, "revoke", revokeEmail);
}

export async function rejectAction(formData: FormData) {
  await act(formData, "reject", rejectEmail);
}
