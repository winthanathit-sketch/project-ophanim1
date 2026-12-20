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
          backgroundColor: "#0f1115",
          backgroundImage:
            "linear-gradient(rgba(59,130,246,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(59,130,246,0.06) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "24px" }}>
          <svg width="96" height="96" viewBox="0 0 64 64">
            <rect width="64" height="64" rx="14" fill="#16191f" />
            <g transform="translate(4 4) scale(.875)">
              <path d="M50.9 17.2A24 24 0 1 0 50.9 46.8" fill="none" stroke="#eef1f6" strokeWidth="7" />
              <path d="M22 23.6A13 13 0 0 0 22 40.4" fill="none" stroke="#3b82f6" strokeWidth="4" strokeLinecap="round" />
              <rect x="28.5" y="28.5" width="7" height="7" fill="#eef1f6" />
              <path d="M35.5 32H51" stroke="#3b82f6" strokeWidth="3" />
              <rect x="52" y="27" width="10" height="10" fill="#3b82f6" />
            </g>
          </svg>
          <span style={{ fontSize: "72px", fontWeight: 700, color: "#eef1f6" }}>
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
