import type { SourceResult } from "./types";

/**
 * The number a source's row shows on its 0-100 track.
 *
 * For a multi-engine source (VirusTotal) that is the share of engines that
 * flagged the indicator, exactly as the source's own page reads it (13/92 →
 * 14), not the app's risk score, which is weighted for the verdict and would
 * read 100. Every other source shows its score as is. The verdict and the
 * aggregate keep using `score`; this changes only what the bar shows.
 */
export function displayScore(s: SourceResult): number | null {
  if (s.status !== "ok") return null;
  const d = s.details as Record<string, unknown> | undefined;
  const flagged = d?.maliciousVendors ?? d?.maliciousEngines;
  const total = d?.totalVendors ?? d?.totalEngines;
  if (typeof flagged === "number" && typeof total === "number" && total > 0) {
    return Math.round((flagged / total) * 100);
  }
  return s.score ?? 0;
}
