import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { requestToken } from "@/lib/access-token";
import { adminEmail, canSignIn, recheckToken, verifiedGmail } from "@/lib/auth-access";
import { authSecret } from "@/lib/auth-secret";
import { getRedis } from "@/lib/ti/cache";

/**
 * One provider (Google), Gmail accounts only, no database. Who may sign in is
 * decided in lib/auth-access.ts: the ADMIN_EMAIL account, plus any Gmail
 * account the admin has approved at /admin.
 *
 * Sessions are JWTs in a signed cookie: with fewer than twenty people and no
 * per-user state to keep, a session table would be a database to run for the
 * sake of a row nobody reads.
 *
 * AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET are picked up from the environment by
 * name, which is why the provider takes no arguments here.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: authSecret(),
  providers: [Google],
  // Short sessions: a stolen cookie is good for hours, not the default 30 days.
  // Active users are re-issued a fresh cookie every 30 minutes.
  session: { strategy: "jwt", maxAge: 12 * 60 * 60, updateAge: 30 * 60 },
  pages: {
    signIn: "/sign-in",
    error: "/auth-error",
  },
  callbacks: {
    // Who may sign in at all. Returning false sends the visitor to
    // `pages.error`, which is the page that explains the refusal in words.
    // A refused but verified Gmail account goes to the request-access page,
    // carrying a signed token for its address, where a button asks the admin.
    async signIn({ profile }) {
      const admin = adminEmail();
      if (await canSignIn(profile, admin, getRedis())) return true;
      const email = verifiedGmail(profile);
      const secret = authSecret();
      if (!email || !admin || !secret) return false;
      return `/request-access?t=${requestToken(email, secret)}`;
    },

    // On sign-in, stamp the check time. Afterwards, re-check approval every few
    // minutes so a revoked account is signed out; returning null ends it.
    jwt({ token, profile }) {
      if (profile) return { ...token, checkedAt: Date.now() };
      return recheckToken(token, Date.now(), adminEmail(), getRedis());
    },

    // What the proxy enforces on every request. This callback is what makes
    // proxy.ts a gate: Auth.js defaults `authorized` to true, so exporting
    // `auth` as the proxy without this would read the session, authorize
    // everyone, and protect nothing.
    authorized({ request, auth: session }) {
      if (session?.user) return true;

      // A caller of /api wants a status it can branch on, not a login page in
      // its JSON parser. Everything else gets the redirect, which carries a
      // callbackUrl back to where the visitor was headed.
      if (request.nextUrl.pathname.startsWith("/api/")) {
        return Response.json({ error: "Unauthorized" }, { status: 401 });
      }
      return false;
    },
  },
});
