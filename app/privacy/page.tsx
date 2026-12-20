import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy · Project Ophanim",
};

/**
 * Public privacy policy. Google requires a reachable one before an OAuth app
 * can leave testing mode, so proxy.ts leaves this path ungated.
 */
export default function PrivacyPage() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-12 text-sm leading-relaxed">
      <h1 className="font-mono text-sm font-medium tracking-[0.14em] uppercase">
        Privacy
      </h1>
      <p className="mt-4">
        Project Ophanim uses Google sign-in only to confirm who you are. It
        reads your name, email address and profile picture from Google and
        uses them solely to decide whether your account is allowed in and to
        show who is signed in.
      </p>
      <p className="mt-4">
        Your email address is stored only if you ask for access (as a pending
        request) or are approved by the admin, so that access can be granted
        or revoked. Nothing is sold or shared with third parties.
      </p>
      <p className="mt-4">
        Indicators you look up (IP addresses, domains, file hashes) are sent to
        public threat-intelligence services to check their reputation, and
        results may be cached.
      </p>
      <p className="mt-4">
        To have your email removed, ask the admin to revoke or reject it.
      </p>
    </main>
  );
}
