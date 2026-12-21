import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { readRequestToken } from "@/lib/access-token";
import { authSecret } from "@/lib/auth-secret";
import { requestAccessAction } from "./actions";

export const metadata: Metadata = {
  title: "Request access · CHECK",
};

/**
 * Where a refused Gmail sign-in lands. Public (outside the proxy gate): the
 * signed token proves Google verified the address a moment ago, so pressing
 * the button files a request for that account only, and emails the admin.
 */
export default async function RequestAccessPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ t?: string; sent?: string }> }>) {
  const { t, sent } = await searchParams;
  const email = readRequestToken(t, authSecret());

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm rounded-md border border-border bg-card p-8">
        <h1 className="font-mono text-sm font-medium tracking-[0.14em] uppercase">
          Request access
        </h1>

        {!email && (
          <p className="mt-4 text-sm text-muted-foreground">
            This link has expired. Sign in again with your Gmail account to
            request access.
          </p>
        )}

        {email && !sent && (
          <>
            <p className="mt-4 text-sm text-muted-foreground">
              <span className="font-mono text-foreground break-all">{email}</span> is
              not approved yet. Ask the admin for access?
            </p>
            <form action={requestAccessAction} className="mt-6">
              <input type="hidden" name="t" value={t} />
              <Button type="submit" className="w-full">
                Request access
              </Button>
            </form>
          </>
        )}

        {email && sent && (
          <p className="mt-4 text-sm text-muted-foreground">
            {sent === "added"
              ? "Request sent. The admin has been emailed; sign in again once you are approved."
              : "Your request is already with the admin. Sign in again once you are approved."}
          </p>
        )}

        <Button variant="outline" className="mt-6 w-full" render={<Link href="/sign-in" />}>
          Back to sign in
        </Button>
      </div>
    </main>
  );
}
