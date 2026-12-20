/**
 * The Check mark: a shield (protection) whose check stroke is drawn as a
 * circuit trace ending in a node (a verified, machine-read signal). The shield
 * takes the text colour; the trace takes the brand colour, so it reads on
 * either theme without a second asset. The same shape lives in app/icon.svg
 * and the OpenGraph images.
 */
export function Logo({ className }: Readonly<{ className?: string }>) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true" focusable="false">
      <path
        d="M32 5 54 13v17c0 14.5-9.4 24.6-22 29-12.6-4.4-22-14.5-22-29V13Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="4.5"
        strokeLinejoin="round"
      />
      <path
        d="M20 33l8.5 8.5L45 25"
        fill="none"
        stroke="var(--brand)"
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="45" cy="25" r="4.2" fill="var(--brand)" />
      <path d="M45 25h5" stroke="var(--brand)" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
