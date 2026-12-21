import type { Metadata } from "next";
import { IBM_Plex_Sans_Thai, Inter, JetBrains_Mono } from "next/font/google";
import { cookies } from "next/headers";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { Banner } from "@/components/Banner";
import { SignOutButton } from "@/components/SignOutButton";
import { LangToggle } from "@/components/i18n/lang-toggle";
import { Translator } from "@/components/i18n/translator";
import { langFrom } from "@/lib/i18n/lang";

// The sans is Inter (variable cut, served from this app's origin by next/font).
// The CSS variable keeps its old name so nothing that reads it needs editing.
// Mono stays the native system stack (see --font-mono in globals.css).
const plexSans = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-plex-sans",
});

// Thai glyphs (Inter has none), used as the fallback after Inter so Latin
// keeps Inter's shapes and Thai gets a matching sans.
const thaiSans = IBM_Plex_Sans_Thai({
  subsets: ["thai"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-thai",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jetbrains",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "https://check.vercel.app",
  ),
  title: "Check",
  description:
    "Check an IP, domain, or file hash against multiple threat-intelligence sources.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const lang = langFrom((await cookies()).get("lang")?.value);
  return (
    <html
      lang={lang}
      data-i18n={lang === "th" ? "pending" : undefined}
      suppressHydrationWarning
      className={`${plexSans.variable} ${thaiSans.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          disableTransitionOnChange
        >
          <Banner signOut={<SignOutButton />} lang={<LangToggle lang={lang} />} />
          {children}
        </ThemeProvider>
        <Translator lang={lang} />
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
