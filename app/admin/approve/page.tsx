import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { Button } from "@/components/ui/button";
import { adminEmail, isAdmin, listAccess, normalizeGmail } from "@/lib/auth-access";
import { getRedis } from "@/lib/ti/cache";
import { approveAction, rejectAction } from "../actions";

export const metadata: Metadata = {
  title: "Approve access · CHECK",
};

/**
 * Where the access-request email's button lands. The link only opens this
 * page: approving is a separate button press (a POST), so a mail scanner that
 * follows links cannot approve anyone, and only the signed-in admin sees it.
 */
export default async function ApprovePage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ email?: string }> }>) {
  const session = await auth();
  if (!isAdmin(session?.user?.email, adminEmail())) notFound();

  const email = normalizeGmail((await searchParams).email);
  const store = getRedis();
  const access = store ? await listAccess(store) : null;
  const pending = !!email && !!access?.pending.includes(email);
  const approved = !!email && !!access?.approved.includes(email);

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm rounded-md border border-border bg-card p-8">
        <h1 className="font-mono text-sm font-medium tracking-[0.14em] uppercase">
          Access request
        </h1>
        {email ? (
          <p className="mt-3 font-mono text-sm break-all">{email}</p>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">No valid Gmail address in this link.</p>
        )}

        {pending && (
          <div className="mt-6 flex gap-2">
            <form action={approveAction} className="flex-1">
              <input type="hidden" name="email" value={email} />
              <Button type="submit" className="w-full">Approve</Button>
            </form>
            <form action={rejectAction} className="flex-1">
              <input type="hidden" name="email" value={email} />
              <Button type="submit" variant="outline" className="w-full">Reject</Button>
            </form>
          </div>
        )}
        {approved && (
          <p className="mt-6 text-sm text-muted-foreground">Already approved.</p>
        )}
        {email && !pending && !approved && (
          <p className="mt-6 text-sm text-muted-foreground">
            This request is no longer pending.
          </p>
        )}

        <Button variant="outline" className="mt-6 w-full" render={<Link href="/admin" />}>
          All requests
        </Button>
      </div>
    </main>
  );
}
