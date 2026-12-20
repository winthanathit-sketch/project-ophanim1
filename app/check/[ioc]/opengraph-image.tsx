import { ImageResponse } from "next/og";
import { detectIOC } from "@/lib/ioc";
import { parseIPv4 } from "@/lib/ip";
import { parseDomain } from "@/lib/domain";
import { parseHash } from "@/lib/hash";
import {
  getCachedDomainResult,
  getCachedHashResult,
  getCachedResult,
} from "@/lib/ti/cache";
import type { Verdict } from "@/lib/ti/types";

export const runtime = "nodejs";
export const alt = "Check threat-intel report";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const VERDICT_META: Record<
  Verdict,
  { label: string; fg: string; bg: string }
> = {
  malicious: { label: "Malicious", fg: "#dc2626", bg: "rgba(220,38,38,0.12)" },
  suspicious: { label: "Suspicious", fg: "#ea580c", bg: "rgba(234,88,12,0.12)" },
  low: { label: "Low risk", fg: "#d97706", bg: "rgba(217,119,6,0.12)" },
  clean: { label: "Clean", fg: "#059669", bg: "rgba(5,150,105,0.12)" },
  unknown: { label: "Unknown", fg: "#6b7280", bg: "rgba(107,114,128,0.12)" },
};

const KIND_LABEL = {
  ip: "IP ADDRESS",
  domain: "DOMAIN",
  hash: "FILE HASH",
} as const;

async function lookup(value: string) {
  const kind = detectIOC(value);
  if (kind === "ip") {
    const p = parseIPv4(value);
    return { kind, result: p ? await getCachedResult(p.ip) : null };
  }
  if (kind === "domain") {
    const p = parseDomain(value);
    return { kind, result: p ? await getCachedDomainResult(p.domain) : null };
  }
  if (kind === "hash") {
    const p = parseHash(value);
    return { kind, result: p ? await getCachedHashResult(p.hash) : null };
  }
  return { kind: null, result: null };
}

export default async function Image({
  params,
}: {
  params: Promise<{ ioc: string }>;
}) {
  const { ioc } = await params;
  const value = decodeURIComponent(ioc);
  const { kind, result } = await lookup(value);
  const verdict = result?.verdict;
  const v = verdict ? VERDICT_META[verdict] : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px",
          backgroundColor: "#0f1115",
          backgroundImage:
            "linear-gradient(rgba(59,130,246,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(59,130,246,0.06) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
          <svg width="64" height="64" viewBox="0 0 64 64">
            <rect width="64" height="64" rx="14" fill="#16191f" />
            <g transform="translate(4 4) scale(.875)">
              <path d="M50.9 17.2A24 24 0 1 0 50.9 46.8" fill="none" stroke="#eef1f6" strokeWidth="7" />
              <path d="M22 23.6A13 13 0 0 0 22 40.4" fill="none" stroke="#3b82f6" strokeWidth="4" strokeLinecap="round" />
              <rect x="28.5" y="28.5" width="7" height="7" fill="#eef1f6" />
              <path d="M35.5 32H51" stroke="#3b82f6" strokeWidth="3" />
              <rect x="52" y="27" width="10" height="10" fill="#3b82f6" />
            </g>
          </svg>
          <span style={{ fontSize: "40px", fontWeight: 700, color: "#eef1f6" }}>
            CHECK
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <span
            style={{ fontSize: "28px", letterSpacing: "2px", color: "#94a3b8" }}
          >
            {kind ? KIND_LABEL[kind] : "INDICATOR"}
          </span>
          <span
            style={{
              fontSize: value.length > 44 ? "44px" : "64px",
              fontWeight: 700,
              color: "#eef1f6",
              wordBreak: "break-all",
            }}
          >
            {value}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "24px" }}>
          {v ? (
            <>
              <span
                style={{
                  display: "flex",
                  fontSize: "34px",
                  fontWeight: 700,
                  color: v.fg,
                  backgroundColor: v.bg,
                  border: `3px solid ${v.fg}`,
                  borderRadius: "16px",
                  padding: "10px 28px",
                }}
              >
                {v.label}
              </span>
              <span style={{ fontSize: "34px", color: "#eef1f6" }}>
                {result?.riskScore}/100 risk
              </span>
            </>
          ) : (
            <span style={{ fontSize: "32px", color: "#94a3b8" }}>
              Threat-intelligence report across multiple sources
            </span>
          )}
        </div>
      </div>
    ),
    size,
  );
}
