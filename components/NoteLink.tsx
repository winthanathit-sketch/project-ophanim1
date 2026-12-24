"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessagesSquare, NotebookPen } from "lucide-react";

/** Pages a signed-out visitor can see, where the link would only bounce. */
const SIGNED_OUT = /^\/(?:sign-in|auth-error|privacy|request-access)/;

const LINK =
  "inline-flex h-9 items-center gap-1.5 rounded-md border border-border px-2.5 font-mono text-xs text-muted-foreground hover:text-foreground";

/** The banner's way to the analyst note writer, and to its teachers' talk. A
 *  phone has no room for the second, which is a tab on the note pages. */
export function NoteLink() {
  if (SIGNED_OUT.test(usePathname() ?? "")) return null;
  return (
    <>
      <Link href="/note" aria-label="Analyst note" className={LINK}>
        <NotebookPen className="size-3.5" />
        <span className="hidden sm:inline">Note</span>
      </Link>
      <Link href="/note/talk" aria-label="Claude and GPT talking" className={`${LINK} max-sm:hidden`}>
        <MessagesSquare className="size-3.5" />
        AI talk
      </Link>
    </>
  );
}
