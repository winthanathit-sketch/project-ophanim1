"use client";

import { ExternalLink } from "lucide-react";
import type { SourceResult } from "@/lib/ti/types";
import { Tile } from "./frame";
import type { Mode } from "./types";

function reportUrl(indicator: string, kind: Mode): string {
    const encoded = encodeURIComponent(indicator);
    if (kind === "ip") return `https://www.virustotal.com/gui/ip-address/${encoded}`;
    if (kind === "domain") return `https://www.virustotal.com/gui/domain/${encoded}`;
    return `https://www.virustotal.com/gui/file/${encoded}`;
}

function count(details: Record<string, unknown> | undefined, key: string): number | null {
    const value = details?.[key];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function Stat({ label, value }: Readonly<{ label: string; value: number | null }>) {
    return (
        <div className="border-l border-border pl-3">
            <div className="font-mono text-[9px] tracking-[0.12em] text-muted-foreground uppercase">{label}</div>
            <div className="mt-1 font-mono text-lg tabular-nums">{value ?? "—"}</div>
        </div>
    );
}

/** A focused view of VirusTotal's result, kept separate from the provider ledger. */
export function VirusTotalTile({
    sources,
    indicator,
    kind,
    pending,
}: Readonly<{
    sources: SourceResult[];
    indicator: string;
    kind: Mode;
    pending: boolean;
}>) {
    const result = sources.find((source) => source.source.id === "virustotal");
    const details = result?.details;
    const malicious = count(details, "maliciousVendors");
    const suspicious = count(details, "suspiciousVendors");
    const harmless = count(details, "harmlessVendors");
    const total = count(details, "totalVendors");
    const reputation = count(details, "reputation");
    const url = reportUrl(indicator, kind);

    let message = "Waiting for VirusTotal";
    if (result?.status === "ok") message = result.summary ?? "Report received";
    else if (result?.status === "skipped") message = result.source.keyEnv ? `Enable with ${result.source.keyEnv}` : "Lookup disabled";
    else if (result?.status === "error" || result?.status === "timeout") message = result.error ?? "VirusTotal did not respond";
    else if (result?.status === "rate_limited") message = "VirusTotal rate limit reached";
    else if (!pending) message = "No VirusTotal result";

    let note = "Unavailable";
    if (result?.status === "ok") note = "Multi-engine reputation";
    else if (pending) note = "Checking";

    return (
        <Tile
            span={12}
            id="virustotal"
            title="VirusTotal report"
            note={note}
            className="space-y-3"
        >
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <div className="break-all font-mono text-xs text-muted-foreground">{indicator}</div>
                    <p className="mt-1 text-sm">{message}</p>
                </div>
                <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1.5 text-xs underline underline-offset-4 hover:text-foreground"
                >
                    Open VirusTotal report <ExternalLink className="size-3" />
                </a>
            </div>
            <div className="grid grid-cols-2 gap-3 border-t border-border pt-3 sm:grid-cols-5">
                <Stat label="Malicious" value={malicious} />
                <Stat label="Suspicious" value={suspicious} />
                <Stat label="Harmless" value={harmless} />
                <Stat label="Engines" value={total} />
                <Stat label="Community score" value={reputation} />
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
                Engine detections are reputation evidence for this indicator; they do not by themselves prove that a file ran or that a host was compromised.
            </p>
        </Tile>
    );
}
