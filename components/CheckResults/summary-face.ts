import { Inter } from "next/font/google";

/**
 * The face of the summary paragraph, on the check page and the scan page:
 * Inter, the same family as the rest of the page, so the assessment reads as
 * part of the console. Loaded here so only pages with a summary pay for it.
 */
export const summaryFace = Inter({ weight: "400", subsets: ["latin"], display: "swap", fallback: ["IBM Plex Sans Thai", "system-ui", "sans-serif"] });
