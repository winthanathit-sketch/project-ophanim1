import { normalizeGmail } from "@/lib/auth-access";

/**
 * Emails the admin when a new Gmail account asks for access, with a button
 * that opens the approve page for that address.
 *
 * Sent through the admin's own Gmail over SMTP: GMAIL_USER is the sending
 * account and GMAIL_APP_PASSWORD a Google App Password for it (Google account
 * → Security → 2-Step Verification → App passwords). With either unset the
 * request is still recorded and shown at /admin; only the email is skipped.
 */

export interface MailConfig {
  user: string;
  pass: string;
}

export function mailConfig(
  env: Record<string, string | undefined> = process.env,
): MailConfig | null {
  const user = normalizeGmail(env.GMAIL_USER);
  const pass = env.GMAIL_APP_PASSWORD?.replaceAll(/\s/g, "");
  return user && pass ? { user, pass } : null;
}

/** The deployment's public origin, for links in the email. */
export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  const explicit = env.AUTH_URL?.trim().replace(/\/+$/, "");
  if (explicit) return explicit;
  const prod = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return prod ? `https://${prod}` : "http://localhost:3000";
}

export function approveLink(base: string, email: string): string {
  return `${base}/admin/approve?email=${encodeURIComponent(email)}`;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function accessRequestMessage(
  email: string,
  admin: string,
  from: string,
  base: string,
): { from: string; to: string; subject: string; text: string; html: string } {
  const link = approveLink(base, email);
  const safe = escapeHtml(email);
  return {
    from: `CHECK <${from}>`,
    to: admin,
    subject: `[CHECK] Access request from ${email}`,
    text: `${email} asked to use CHECK.\n\nApprove or reject: ${link}\n\nAll requests: ${base}/admin`,
    html: `<div style="font-family:system-ui,sans-serif;max-width:480px">
<p style="font-size:16px"><b>${safe}</b> asked to use CHECK.</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#0891b2;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">Review and approve</a></p>
<p style="color:#64748b;font-size:13px">Or see every request at <a href="${escapeHtml(base)}/admin">${escapeHtml(base)}/admin</a>.</p>
</div>`,
  };
}

/** Sends the access-request email; resolves without sending when unconfigured. */
export async function sendAccessRequestEmail(
  email: string,
  admin: string,
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  const config = mailConfig(env);
  if (!config) return;
  const { createTransport } = await import("nodemailer");
  const transport = createTransport({
    service: "gmail",
    auth: { user: config.user, pass: config.pass },
  });
  await transport.sendMail(accessRequestMessage(email, admin, config.user, siteUrl(env)));
}
