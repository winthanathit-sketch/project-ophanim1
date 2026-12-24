import Link from "next/link";
import type { T } from "./shared";

export type NotePage = "note" | "ask" | "brain" | "talk";

/** Moves between the note writer, the questions and the AI's brain. */
export function Nav({ t, here }: Readonly<{ t: T; here: NotePage }>) {
  const pages: { id: NotePage; href: string; label: string }[] = [
    { id: "note", href: "/note", label: t("เขียนโน้ต", "Write a note") },
    { id: "ask", href: "/note/ask", label: t("ถามตอบ", "Ask") },
    { id: "brain", href: "/note/brain", label: t("สมอง AI", "AI brain") },
    { id: "talk", href: "/note/talk", label: "Claude × GPT" },
  ];
  return (
    <nav aria-label="Analyst note" className="flex gap-1">
      {pages.map((p) => (
        <Link
          key={p.id}
          href={p.href}
          aria-current={p.id === here ? "page" : undefined}
          className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:text-foreground"
        >
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
