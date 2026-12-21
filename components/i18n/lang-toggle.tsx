"use client";

function setLangCookie(lang: "th" | "en") {
  document.cookie = `lang=${lang}; path=/; max-age=31536000; samesite=lax; secure`;
}

/** TH / EN switch in the banner. Stores the choice for a year, then reloads. */
export function LangToggle({ lang }: Readonly<{ lang: "th" | "en" }>) {
  const set = (next: "th" | "en") => {
    if (next === lang) return;
    setLangCookie(next);
    globalThis.location.replace(globalThis.location.href);
  };
  return (
    <div
      data-no-translate
      className="inline-flex h-9 items-center overflow-hidden rounded-md border border-border font-mono text-xs"
      role="group"
      aria-label="Language"
    >
      {(["th", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => set(l)}
          aria-pressed={lang === l}
          className={
            lang === l
              ? "h-full bg-primary px-2.5 text-primary-foreground"
              : "h-full px-2.5 text-muted-foreground hover:text-foreground"
          }
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
