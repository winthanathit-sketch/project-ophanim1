"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { countRepeats, createMasker, type Masker } from "@/lib/note/mask";
import { FORM_EN, FORM_TH } from "@/lib/note/prompts";
import type { SavedNote } from "@/lib/note/store";
import type { NoteEvent } from "@/lib/note/write";
import { readNdjson } from "@/lib/ndjson";
import { Saved } from "./Saved";
import { Settings, type SettingsView } from "./Settings";
import { AI_NAME, api, codeOf, errorText, FIELD, type Lang, type T } from "./shared";

interface Note {
  id?: string;
  caseId: string;
  th: string;
  en: string;
  /** The text the AI wrote, to tell which language a person edited. */
  aiTh: string;
  aiEn: string;
}

const BLANK: Note = { caseId: "", th: "", en: "", aiTh: "", aiEn: "" };
const WORDS_KEY = "check-note-hide-words";

function progressText(event: NoteEvent, t: T): string | null {
  if (event.type === "drafting") {
    const names = event.ids.map((id) => AI_NAME[id]).join(", ");
    return t(`${names} กำลังวิเคราะห์แยกกัน…`, `${names} are analysing separately…`);
  }
  if (event.type === "writing") {
    return t(`${AI_NAME[event.id]} กำลังตรวจและเขียนโน้ต…`, `${AI_NAME[event.id]} is checking and writing…`);
  }
  return null;
}

/** Stream one note, reporting progress, and return the finished text. */
async function requestNote(
  body: unknown,
  signal: AbortSignal,
  onEvent: (event: NoteEvent) => void,
): Promise<void> {
  const res = await fetch("/api/note", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? "failed");
  }
  let finished = false;
  for await (const event of readNdjson<NoteEvent>(res.body)) {
    if (event.type === "error") throw new Error(event.code);
    if (event.type === "done") finished = true;
    onEvent(event);
  }
  if (!finished) throw new Error("timeout");
}

function CopyButton({ text, label, t }: Readonly<{ text: string; label: string; t: T }>) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="lg"
      variant="outline"
      disabled={!text}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? t("คัดลอกแล้ว", "Copied") : label}
    </Button>
  );
}

export function NoteWriter({ lang, admin }: Readonly<{ lang: Lang; admin: boolean }>) {
  const t: T = (th, en) => (lang === "th" ? th : en);
  const [log, setLog] = useState("");
  const [caseId, setCaseId] = useState("");
  const [analyst, setAnalyst] = useState("");
  const [words, setWords] = useState("");
  const [note, setNote] = useState<Note>(BLANK);
  const [busy, setBusy] = useState<"" | "write" | "save">("");
  const [message, setMessage] = useState("");
  const [skipped, setSkipped] = useState<string[]>([]);
  const [proposals, setProposals] = useState<string[]>([]);
  const [saved, setSaved] = useState<SavedNote[]>([]);
  const [settings, setSettings] = useState<SettingsView | null>(null);
  const masker = useRef<Masker>(createMasker());
  const abort = useRef<AbortController | null>(null);
  const output = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const { notes } = await api<{ notes: SavedNote[] }>("saved", "GET").catch(() => ({ notes: [] }));
    setSaved(notes);
  }, []);
  useEffect(() => {
    // Kept in this browser only: the words are themselves internal data.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser storage is readable only after mount
    setWords(localStorage.getItem(WORDS_KEY) ?? "");
    void refresh();
  }, [refresh]);

  const write = async () => {
    const mask = createMasker(words);
    const safe = mask.hide(log.trim());
    const before = note;
    masker.current = mask;
    abort.current = new AbortController();
    setBusy("write");
    setMessage("");
    setSkipped([]);
    setProposals([]);
    setNote({ ...BLANK, caseId });
    try {
      await requestNote(
        { log: safe, counts: countRepeats(safe), caseId: mask.hide(caseId), analyst: mask.hide(analyst) },
        abort.current.signal,
        (event) => {
          const progress = progressText(event, t);
          if (progress) setMessage(progress);
          if (event.type === "draft" && event.error) {
            const line = `${AI_NAME[event.id]}: ${errorText(event.error, t)}`;
            setSkipped((lines) => [...lines, line]);
          }
          if (event.type === "text" || event.type === "done") {
            const th = mask.show(event.th);
            const en = mask.show(event.en);
            setNote({ caseId, th, en, aiTh: th, aiEn: en });
          }
        },
      );
      setMessage(t("เขียนเสร็จแล้ว ตรวจกับ log จริงก่อนใช้", "Done. Check it against the real logs before use"));
    } catch (err) {
      setNote(before);
      setMessage(abort.current.signal.aborted ? t("หยุดแล้ว", "Stopped") : errorText(codeOf(err), t));
    }
    setBusy("");
  };

  const approve = async () => {
    const mask = masker.current;
    setBusy("save");
    setProposals([]);
    let next = note;
    let warning = "";
    try {
      if (note.aiTh && (note.th.trim() !== note.aiTh.trim() || note.en.trim() !== note.aiEn.trim())) {
        setMessage(t("กำลังปรับอีกภาษาให้ตรงและหากฎใหม่…", "Matching the other language and looking for new rules…"));
        try {
          const learned = await api<{ th: string; en: string; lessons: string[] }>("learn", "POST", {
            aiTh: mask.hide(note.aiTh),
            aiEn: mask.hide(note.aiEn),
            th: mask.hide(note.th),
            en: mask.hide(note.en),
          });
          const th = mask.show(learned.th);
          const en = mask.show(learned.en);
          next = { ...note, th, en, aiTh: th, aiEn: en };
          setProposals(learned.lessons);
        } catch (err) {
          warning = ` ${t("แต่ปรับอีกภาษาไม่สำเร็จ โปรดตรวจให้ตรงกัน", "but the languages were not matched, so check both")}: ${errorText(codeOf(err), t)}`;
        }
      }
      const { note: stored } = await api<{ note: SavedNote }>("saved", "POST", {
        id: next.id,
        caseId: mask.hide(next.caseId),
        th: mask.hide(next.th),
        en: mask.hide(next.en),
      });
      setNote({ ...next, id: stored.id });
      setMessage(t("บันทึกแล้ว", "Saved") + warning);
      await refresh();
    } catch (err) {
      setNote(next);
      setMessage(errorText(codeOf(err), t));
    }
    setBusy("");
  };

  const teach = async (text: string) => {
    try {
      setSettings(await api<SettingsView>("settings", "POST", { action: "teach", text }));
      setProposals((all) => all.filter((p) => p !== text));
    } catch (err) {
      setMessage(errorText(codeOf(err), t));
    }
  };

  const openSaved = (n: SavedNote) => {
    if (busy) return;
    masker.current = createMasker(words);
    setNote({ id: n.id, caseId: n.caseId, th: n.th, en: n.en, aiTh: n.th, aiEn: n.en });
    setProposals([]);
    setMessage("");
    output.current?.scrollIntoView({ block: "start" });
  };
  const remove = async (id: string) => {
    try {
      await api("saved", "DELETE", { id });
      if (note.id === id) setNote({ ...note, id: undefined });
      await refresh();
    } catch (err) {
      setMessage(errorText(codeOf(err), t));
    }
  };

  const ready = Boolean(note.th && note.en);
  return (
    <main data-no-translate className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Analyst note</h1>
      {admin && <Settings t={t} view={settings} onView={setSettings} />}

      <section className="space-y-3">
        <label htmlFor="note-log" className="block font-semibold">
          {t("วาง alert หรือ log และสิ่งที่ทำไปแล้ว", "Paste an alert or log, and actions already taken")}
        </label>
        <textarea
          id="note-log"
          rows={9}
          maxLength={90000}
          spellCheck={false}
          className={`${FIELD} font-mono`}
          value={log}
          onChange={(e) => setLog(e.target.value)}
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-sm">
            <span>Case ID</span>
            <input id="note-case" maxLength={150} autoComplete="off" className={FIELD} value={caseId} onChange={(e) => setCaseId(e.target.value)} />
          </label>
          <label className="space-y-1 text-sm">
            <span>{t("ผู้วิเคราะห์", "Analyst")}</span>
            <input id="note-analyst" maxLength={150} autoComplete="off" className={FIELD} value={analyst} onChange={(e) => setAnalyst(e.target.value)} />
          </label>
          <label className="space-y-1 text-sm">
            <span>{t("คำที่ต้องปิด คั่นด้วยจุลภาค", "Words to hide, separated by commas")}</span>
            <input
              id="note-words"
              autoComplete="off"
              className={FIELD}
              value={words}
              placeholder={t("ชื่อบริษัท, ชื่อเซิร์ฟเวอร์", "company name, server name")}
              onChange={(e) => {
                setWords(e.target.value);
                localStorage.setItem(WORDS_KEY, e.target.value);
              }}
            />
          </label>
        </div>
        <p className="max-w-prose text-sm text-muted-foreground">
          {t(
            "IP ภายใน อีเมล และชื่อผู้ใช้แบบ user=… ถูกปิดในเบราว์เซอร์ก่อนส่ง รหัสผ่านและ token ถูกลบทิ้ง ข้อมูลภายในแบบอื่นต้องใส่ในช่องคำที่ต้องปิด",
            "Internal IPs, emails and usernames written as user=… are hidden in your browser before sending. Passwords and tokens are removed. List any other internal names in the words to hide.",
          )}
        </p>
        <div className="flex gap-2">
          <Button size="lg" disabled={!log.trim() || busy !== ""} onClick={write}>
            {t("เขียน analyst note", "Write analyst note")}
          </Button>
          {busy === "write" && (
            <Button size="lg" variant="outline" onClick={() => abort.current?.abort()}>
              {t("หยุด", "Stop")}
            </Button>
          )}
        </div>
      </section>

      <section ref={output} className="scroll-mt-4 space-y-3">
        <div role="status" className="min-h-5 text-sm">
          {message}
          {skipped.map((line) => (
            <p key={line} className="text-muted-foreground">{line}</p>
          ))}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {(["th", "en"] as const).map((l) => (
            <div key={l} className="min-w-0 space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor={`note-${l}`} className="font-semibold">{l === "th" ? "ไทย" : "English"}</label>
                <CopyButton t={t} text={note[l]} label={t("คัดลอก", "Copy")} />
              </div>
              <textarea
                id={`note-${l}`}
                rows={24}
                spellCheck={false}
                readOnly={busy !== "" || !note[l]}
                className={`${FIELD} leading-relaxed`}
                value={note[l]}
                placeholder={l === "th" ? FORM_TH : FORM_EN}
                onChange={(e) => setNote({ ...note, [l]: e.target.value })}
              />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="lg" disabled={!ready || busy !== ""} onClick={approve}>
            {t("อนุมัติและบันทึก", "Approve and save")}
          </Button>
          <CopyButton t={t} text={ready ? `${note.th}\n\n${"-".repeat(40)}\n\n${note.en}` : ""} label={t("คัดลอกทั้งคู่", "Copy both")} />
        </div>
        {proposals.length > 0 && (
          <div className="rounded-lg border border-border bg-card p-4">
            <h2 className="pb-2 text-sm font-semibold">
              {t("กฎที่ AI สรุปจากการแก้ของคุณ เลือกเฉพาะข้อที่ไม่มีข้อมูลลูกค้า", "Rules drawn from your edit. Add only those with no customer data")}
            </h2>
            <ul>
              {proposals.map((p) => (
                <li key={p} className="flex items-center gap-3 border-t border-border py-2 text-sm">
                  <span className="min-w-0 flex-1 wrap-anywhere">{p}</span>
                  <Button onClick={() => teach(p)}>{t("สอน AI", "Teach")}</Button>
                  <Button variant="outline" onClick={() => setProposals((all) => all.filter((x) => x !== p))}>
                    {t("ไม่ใช้", "Skip")}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <Saved t={t} notes={saved} onOpen={openSaved} onDelete={remove} />
    </main>
  );
}
