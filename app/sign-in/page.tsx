import type { Metadata } from "next";
import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";
import { Button } from "@/components/ui/button";
import { ADMIN_PROVIDER, adminPassword } from "@/lib/admin-password";

export const metadata: Metadata = {
  title: "Sign in · Check",
};

/**
 * Google for everyone, and a password form for the admin when ADMIN_PASSWORD
 * is set.
 *
 * A server component with a server action rather than a client handler: there
 * is nothing for a client bundle to do here.
 *
 * proxy.ts cannot gate this path, or it would redirect the sign-in page to
 * itself, so the "already signed in" case is handled here instead. Without it
 * a signed-in visitor who lands on /sign-in (a stale tab, a bookmark, the Back
 * button) is offered a door they are already through.
 *
 * The redirect goes home rather than to `callbackUrl`. That parameter is
 * attacker-controllable, and sending a signed-in user wherever it points is an
 * open redirect; Auth.js validates it during a real sign-in, but nothing
 * validates it here.
 */
async function adminSignIn(form: FormData) {
  "use server";
  try {
    await signIn(ADMIN_PROVIDER, { password: form.get("password"), redirectTo: "/" });
  } catch (err) {
    // A refused password is an AuthError; success is a redirect, rethrown.
    if (err instanceof AuthError) redirect("/sign-in?error=admin");
    throw err;
  }
}

export default async function SignInPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ error?: string }> }>) {
  const session = await auth();
  if (session?.user) redirect("/");
  const failed = (await searchParams).error === "admin";

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm rounded-md border border-border bg-background p-8">
        <h1 className="font-mono text-sm font-medium tracking-[0.14em] uppercase">
          Sign in
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">
          This tool is limited to Gmail accounts approved by the admin.
        </p>
        <form
          className="mt-6"
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/" });
          }}
        >
          <Button type="submit" className="w-full">
            Continue with Google
          </Button>
        </form>
        {adminPassword() && (
          <form action={adminSignIn} className="mt-6 border-t border-border pt-6">
            <label htmlFor="admin-password" className="font-mono text-xs tracking-[0.14em] uppercase text-muted-foreground">
              Admin sign-in
            </label>
            <input
              id="admin-password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              placeholder="Admin password"
              className="mt-2 h-9 w-full rounded-md border border-border bg-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {failed && (
              <p role="alert" className="mt-2 text-xs text-destructive">
                Wrong password, or too many tries. Wait a minute and try again.
              </p>
            )}
            <Button type="submit" variant="outline" className="mt-3 w-full">
              Sign in as admin
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}
