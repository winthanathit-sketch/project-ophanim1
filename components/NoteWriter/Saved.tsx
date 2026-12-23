"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { SavedNote } from "@/lib/note/store";
import { FIELD, type T } from "./shared";

/** The person's own saved notes, with internal data still hidden. */
export function Saved({
  t,
  notes,
  onOpen,
  onDelete,
}: Readonly<{ t: T; notes: SavedNote[]; onOpen: (note: SavedNote) => void; onDelete: (id: string) => void }>) {
  const [query, setQuery] = useState("");
  const [armed, setArmed] = useState("");
  const q = query.trim().toLowerCase();
  const shown = notes.filter((n) => `${n.caseId}\n${n.th}\n${n.en}`.toLowerCase().includes(q));
  return (
    <section className="space-y-3">
      <h2 className="font-semibold">{t("โน้ตที่บันทึก", "Saved notes")}</h2>
      <input
        id="note-search"
        type="search"
        className={FIELD}
        value={query}
        aria-label={t("ค้นหา", "Search")}
        placeholder={t("ค้นหา", "Search")}
        onChange={(e) => setQuery(e.target.value)}
      />
      {shown.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("ไม่มีโน้ต", "No notes")}</p>
      )}
      <ul>
        {shown.map((n) => (
          <li key={n.id} className="flex items-center gap-3 border-t border-border py-2">
            <button type="button" className="min-w-0 flex-1 py-1 text-start hover:text-brand" onClick={() => onOpen(n)}>
              <span className="block truncate text-sm font-medium">
                {n.caseId || /1\. .*?:\s*(.+)/.exec(n.th)?.[1] || t("ไม่มีชื่อ", "Untitled")}
              </span>
              <span className="text-xs text-muted-foreground">{new Date(n.updated).toLocaleString("en-GB")}</span>
            </button>
            <Button
              variant="outline"
              onBlur={() => setArmed("")}
              onClick={() => (armed === n.id ? onDelete(n.id) : setArmed(n.id))}
            >
              {armed === n.id ? t("ยืนยันลบ", "Confirm") : t("ลบ", "Delete")}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
