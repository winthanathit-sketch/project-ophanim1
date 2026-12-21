"use server";

import { redirect } from "next/navigation";
import { readRequestToken } from "@/lib/access-token";
import { sendAccessRequestEmail } from "@/lib/access-mail";
import { adminEmail, logAudit, requestAccess } from "@/lib/auth-access";
import { authSecret } from "@/lib/auth-secret";
import { getRedis } from "@/lib/ti/cache";

/** The "request access" button: files the request and emails the admin. */
export async function requestAccessAction(formData: FormData) {
  const token = String(formData.get("t") ?? "");
  const email = readRequestToken(token, authSecret());
  const admin = adminEmail();
  const store = getRedis();
  if (!email || !admin || !store) redirect("/auth-error");

  const result = await requestAccess(store, email, (e) => sendAccessRequestEmail(e, admin));
  if (result === "added") {
    await logAudit(store, { at: new Date().toISOString(), by: email, action: "request", email });
  }
  redirect(`/request-access?t=${encodeURIComponent(token)}&sent=${result}`);
}
