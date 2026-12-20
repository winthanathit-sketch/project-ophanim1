const GMAIL_ADDRESS = /^[a-z0-9]+(?:\.[a-z0-9]+)*@gmail\.com$/;

/**
 * Only explicitly listed personal Gmail addresses are admitted. The list is
 * comma-separated, case-insensitive, and fails closed when missing, empty, or
 * containing a non-Gmail address. Match Google's returned address exactly;
 * do not expand dots, plus aliases, or other domains.
 */
export function isAllowedEmail(email: unknown, allowedEmails: string | undefined): boolean {
  if (typeof email !== "string") return false;
  const normalized = email.trim().toLowerCase();
  if (!GMAIL_ADDRESS.test(normalized)) return false;
  if (!allowedEmails) return false;

  const allowed = allowedEmails.split(",").map((entry) => entry.trim().toLowerCase());
  if (!allowed.every((entry) => GMAIL_ADDRESS.test(entry))) return false;
  return allowed.includes(normalized);
}

/** Google must verify the address; Workspace and incomplete profiles fail closed. */
export function isAllowedProfile(profile: unknown, allowedEmails: string | undefined): boolean {
  if (typeof profile !== "object" || profile === null) return false;
  const { email, email_verified, hd } = profile as {
    email?: unknown;
    email_verified?: unknown;
    hd?: unknown;
  };
  return email_verified === true && hd === undefined && isAllowedEmail(email, allowedEmails);
}
