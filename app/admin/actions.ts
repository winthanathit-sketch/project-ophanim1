"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import {
  adminEmail,
  approveEmail,
  isAdmin,
  rejectEmail,
  revokeEmail,
} from "@/lib/auth-access";
import { getRedis } from "@/lib/ti/cache";

// Server actions are public endpoints, so each one checks for the admin itself
// rather than trusting that only the admin page can call it.
async function adminStore() {
  const session = await auth();
  if (!isAdmin(session?.user?.email, adminEmail())) {
    throw new Error("Forbidden");
  }
  const store = getRedis();
  if (!store) throw new Error("Redis is not configured");
  return store;
}

export async function approveAction(formData: FormData) {
  await approveEmail(await adminStore(), formData.get("email"));
  revalidatePath("/admin");
  redirect("/admin");
}

export async function revokeAction(formData: FormData) {
  await revokeEmail(await adminStore(), formData.get("email"));
  revalidatePath("/admin");
}

export async function rejectAction(formData: FormData) {
  await rejectEmail(await adminStore(), formData.get("email"));
  revalidatePath("/admin");
  redirect("/admin");
}
