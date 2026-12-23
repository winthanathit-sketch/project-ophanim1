"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NotebookPen } from "lucide-react";

/** Pages a signed-out visitor can see, where the link would only bounce. */
const SIGNED_OUT = /^\/(?:sign-in|auth-error|privacy|request-access)/;

/** The banner's way to the analyst note writer. */
export function NoteLink() {
  if (SIGNED_OUT.test(usePathname() ?? "")) return null;
  return (
    <Link
      href="/note"
      aria-label="Analyst note"
      className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-2.5 font-mono text-xs text-muted-foreground hover:text-foreground"
    >
      <NotebookPen className="size-3.5" />
      <span className="hidden sm:inline">Note</span>
    </Link>
  );
}
