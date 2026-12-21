import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminEmail, isAdmin, listAccess, listAudit } from "@/lib/auth-access";
import { getRedis } from "@/lib/ti/cache";
import { approveAction, rejectAction, revokeAction } from "./actions";

export const metadata: Metadata = {
  title: "Access · Check",
};

/**
 * The admin's page for deciding who may sign in. Anyone else gets a 404, so
 * the page does not advertise that it exists.
 */
export default async function AdminPage() {
  const session = await auth();
  if (!isAdmin(session?.user?.email, adminEmail())) notFound();

  const store = getRedis();
  const access = store ? await listAccess(store) : null;
  const audit = store ? await listAudit(store) : [];

  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 py-12">
      <h1 className="font-mono text-sm font-medium tracking-[0.14em] uppercase">
        Access
      </h1>

      {access ? (
        <>
          <form action={approveAction} className="mt-6 flex gap-2">
            <Input
              name="email"
              type="email"
              required
              placeholder="someone@gmail.com"
              pattern=".+@gmail\.com"
            />
            <Button type="submit">Approve</Button>
          </form>

          <Section title="Pending requests" empty="No pending requests.">
            {access.pending.map((email) => (
              <Row key={email} email={email}>
                <EmailButton action={approveAction} email={email} label="Approve" />
                <EmailButton
                  action={rejectAction}
                  email={email}
                  label="Reject"
                  variant="outline"
                />
              </Row>
            ))}
          </Section>

          <Section title="Approved" empty="No approved accounts yet.">
            {access.approved.map((email) => (
              <Row key={email} email={email}>
                <EmailButton
                  action={revokeAction}
                  email={email}
                  label="Revoke"
                  variant="outline"
                />
              </Row>
            ))}
          </Section>

          <section className="mt-10">
            <h2 className="text-sm font-medium">Recent activity</h2>
            {audit.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">Nothing yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border rounded-md border border-border font-mono text-xs">
                {audit.map((a) => (
                  <li key={`${a.at}-${a.email}-${a.action}`} className="flex flex-wrap gap-x-3 px-3 py-2">
                    <span className="text-muted-foreground">{a.at.slice(0, 16).replace("T", " ")}</span>
                    <span className="uppercase">{a.action}</span>
                    <span className="break-all">{a.email}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : (
        <p className="mt-6 text-sm text-muted-foreground">
          Redis is not configured, so approvals cannot be stored. Set the
          Upstash variables to manage access.
        </p>
      )}
    </main>
  );
}

function Section({
  title,
  empty,
  children,
}: Readonly<{ title: string; empty: string; children: React.ReactNode[] }>) {
  return (
    <section className="mt-10">
      <h2 className="text-sm font-medium">{title}</h2>
      {children.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-3 divide-y divide-border rounded-md border border-border">
          {children}
        </ul>
      )}
    </section>
  );
}

function Row({
  email,
  children,
}: Readonly<{ email: string; children: React.ReactNode }>) {
  return (
    <li className="flex items-center justify-between gap-2 px-3 py-2">
      <span className="truncate font-mono text-sm">{email}</span>
      <div className="flex gap-2">{children}</div>
    </li>
  );
}

function EmailButton({
  action,
  email,
  label,
  variant = "default",
}: Readonly<{
  action: (formData: FormData) => Promise<void>;
  email: string;
  label: string;
  variant?: "default" | "outline";
}>) {
  return (
    <form action={action}>
      <input type="hidden" name="email" value={email} />
      <Button type="submit" size="sm" variant={variant}>
        {label}
      </Button>
    </form>
  );
}
