import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt = "Check: know your IOCs at a glance";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: "32px",
          padding: "80px",
          backgroundColor: "#0b1220",
          backgroundImage:
            "linear-gradient(rgba(34,211,238,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,0.07) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "24px" }}>
          <svg width="96" height="96" viewBox="0 0 64 64">
            <rect width="64" height="64" rx="14" fill="#0b1220" />
            <path
              d="M32 7 52 14.5v15.5c0 13.2-8.5 22.4-20 26.4-11.5-4-20-13.2-20-26.4V14.5Z"
              fill="none"
              stroke="#e6f1ff"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <path
              d="M21 32.5l8 8L44 25.5"
              fill="none"
              stroke="#22d3ee"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="44" cy="25.5" r="3.8" fill="#22d3ee" />
          </svg>
          <span style={{ fontSize: "72px", fontWeight: 700, color: "#e6f1ff" }}>
            CHECK
          </span>
        </div>
        <span style={{ fontSize: "38px", color: "#94a3b8" }}>
          Check an IP, domain, or file hash against many threat-intel sources.
        </span>
      </div>
    ),
    size,
  );
}
