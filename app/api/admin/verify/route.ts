import { NextResponse, type NextRequest } from "next/server";
import { adminEmail, isAdmin } from "@/lib/auth-access";
import { detectIOC, refangIOC } from "@/lib/ioc";
import { PER_SOURCE_TIMEOUT_MS } from "@/lib/ti/orchestrate";
import { sources as ipSources } from "@/lib/ti/registry";
import { domainSources } from "@/lib/ti/domain/registry";
import { hashSources } from "@/lib/ti/hash/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Admin-only accuracy check. Runs every enabled source for one indicator and
 * returns what the app would show (status, summary, score, verdict fields)
 * next to the source's own raw response, so the two can be compared. Never
 * cached, never recorded in history.
 */
export async function GET(request: NextRequest) {
  const { auth } = await import("@/auth");
  const session = await auth();
  if (!isAdmin(session?.user?.email, adminEmail())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const [{ overLimit }, { getRedis }] = await Promise.all([
    import("@/lib/rate-limit"),
    import("@/lib/ti/cache"),
  ]);
  const { limited, retryAfter } = await overLimit(getRedis(), `verify:${session?.user?.email}`, 30);
  if (limited) {
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  const ioc = refangIOC(request.nextUrl.searchParams.get("ioc") ?? "");
  const kind = detectIOC(ioc);
  if (kind !== "ip" && kind !== "domain" && kind !== "hash") return NextResponse.json({ error: "Not an IP, domain or hash" }, { status: 422 });
  const list = { ip: ipSources, domain: domainSources, hash: hashSources }[kind];
  const value = kind === "hash" ? ioc.toLowerCase() : ioc;

  const results = await Promise.all(
    list
      .filter((s) => s.isEnabled())
      .map(async (s) => {
        const started = Date.now();
        try {
          const f = await s.check(
            value,
            AbortSignal.timeout(s.meta.timeoutMs ?? PER_SOURCE_TIMEOUT_MS),
          );
          return {
            id: s.meta.id,
            name: s.meta.name,
            weight: s.meta.weight,
            ms: Date.now() - started,
            status: f.status,
            score: f.score,
            malicious: f.malicious,
            summary: f.summary,
            categories: f.categories,
            details: f.details,
            geo: f.geo,
            error: f.error,
            raw: f.raw,
          };
        } catch (err) {
          return {
            id: s.meta.id,
            name: s.meta.name,
            ms: Date.now() - started,
            status: "error",
            error: err instanceof Error ? err.message : String(err),
          };
        }
      }),
  );
  return NextResponse.json({ ioc: value, kind, results });
}
