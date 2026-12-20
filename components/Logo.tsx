/**
 * The CHECK mark: an aperture. An open "C" ring with a lens arc inside it and
 * a scan beam leaving through the opening to a single lit pixel: the indicator
 * read, measured, and reported. The ring takes the text colour and the beam
 * the brand colour, so it works on either theme. app/icon.svg and the
 * OpenGraph images draw the same shape.
 */
export function Logo({ className }: Readonly<{ className?: string }>) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" focusable="false">
      <path
        d="M50.9 17.2A24 24 0 1 0 50.9 46.8"
        fill="none"
        stroke="currentColor"
        strokeWidth="7"
      />
      <path
        d="M22 23.6A13 13 0 0 0 22 40.4"
        fill="none"
        stroke="var(--brand)"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <rect x="28.5" y="28.5" width="7" height="7" fill="currentColor" />
      <path d="M35.5 32H51" stroke="var(--brand)" strokeWidth="3" />
      <rect x="52" y="27" width="10" height="10" fill="var(--brand)" />
    </svg>
  );
}
