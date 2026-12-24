"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { proposeWording, writeNote, type TeamKnowledge } from "@/lib/note/engine";
import { applyHelp, type Help } from "@/lib/note/helper";
import { createMasker } from "@/lib/note/mask";
import { parseLog } from "@/lib/note/parse";
import { addReputation, lookupable, lookUp, LOOKUP_LIMIT } from "@/lib/note/reputation";
import type { SavedNote } from "@/lib/note/store";
import { Saved } from "./Saved";
import { Gemini } from "./Gemini";
import { Team } from "./Team";
import { api, codeOf, errorText, FIELD, type Lang, type T } from "./shared";

interface Note {
  id?: string;
  caseId: string;
  th: string;
  en: string;
  /** The text the AI wrote, to tell what a person changed. */
  aiTh: string;
  aiEn: string;
}

const BLANK: Note = { caseId: "", th: "", en: "", aiTh: "", aiEn: "" };
const NO_TEAM: TeamKnowledge = { rules: [], wording: [] };
const WORDS_KEY = "check-note-hide-words";
type Proposal = { from: string; to: string };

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
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [saved, setSaved] = useState<SavedNote[]>([]);
  const [gemini, setGemini] = useState<{ model: string | null; paid: boolean }>({ model: null, paid: false });
  const [team, setTeam] = useState<TeamKnowledge>(NO_TEAM);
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
    api<TeamKnowledge>("team", "GET").then(setTeam, () => undefined);
    api<{ model: string | null; paid: boolean }>("gemini", "GET").then(setGemini, () => undefined);
  }, [refresh]);

  const write = () => {
    const { th, en } = writeNote(log, { caseId: caseId.trim(), analyst: analyst.trim(), now: new Date() }, team);
    setNote({ caseId: caseId.trim(), th, en, aiTh: th, aiEn: en });
    setProposals([]);
    setMessage(t("เขียนเสร็จแล้ว ตรวจกับ log จริงก่อนใช้", "Done. Check it against the real logs before use"));
    output.current?.scrollIntoView({ block: "start" });
  };

  // A word to hide may be the customer's own domain, which must not be sent.
  const hidden = words.toLowerCase().split(",").map((w) => w.trim()).filter(Boolean);
  const iocs = lookupable(log).filter((x) => !hidden.some((w) => x.ioc.toLowerCase().includes(w)));
  const checkIocs = async () => {
    setBusy(true);
    setMessage(t("กำลังตรวจ IOC…", "Checking the IOCs…"));
    const results = await Promise.all(iocs.slice(0, LOOKUP_LIMIT).map((x) => lookUp(x.ioc, x.kind)));
    setNote((n) => ({
      ...n,
      th: addReputation(n.th, "th", results),
      en: addReputation(n.en, "en", results),
      aiTh: addReputation(n.aiTh, "th", results),
      aiEn: addReputation(n.aiEn, "en", results),
    }));
    const left = iocs.length - results.length;
    setMessage(
      left > 0
        ? t(`เพิ่มผลในข้อ 5 แล้ว ยังไม่ได้ตรวจอีก ${left} รายการ`, `Added to section 5. ${left} more not checked`)
        : t("เพิ่มผล VirusTotal ในข้อ 5 แล้ว", "VirusTotal results added to section 5"),
    );
    setBusy(false);
  };

  const askGemini = async () => {
    // Host names in the log are internal too, so they are hidden unasked.
    const mask = createMasker([words, ...parseLog(log).hosts].join(","));
    setBusy(true);
    setMessage(t("Gemini กำลังช่วยเขียน…", "Gemini is helping…"));
    try {
      const help = await api<Help>("gemini", "POST", {
        log: mask.hide(log),
        th: mask.hide(note.th),
        en: mask.hide(note.en),
      });
      const th = mask.show(applyHelp(mask.hide(note.th), "th", help));
      const en = mask.show(applyHelp(mask.hide(note.en), "en", help));
      setNote({ ...note, th, en, aiTh: th, aiEn: en });
      const cut = help.dropped > 0 ? t(` ตัดออก ${help.dropped} ข้อที่ไม่มีหลักฐานรองรับ`, ` ${help.dropped} unsupported point(s) removed.`) : "";
      setMessage(t("Gemini ช่วยเขียนข้อ 1, 6, 9, 10 แล้ว ตรวจก่อนใช้", "Gemini rewrote sections 1, 6, 9 and 10. Check them before use.") + cut);
    } catch (err) {
      setMessage(errorText(codeOf(err), t));
    }
    setBusy(false);
  };

  const save = async () => {
    // Seeing the log first teaches the masker which names are usernames.
    const mask = createMasker(words);
    mask.hide(log);
    setBusy(true);
    try {
      const { note: stored } = await api<{ note: SavedNote }>("saved", "POST", {
        id: note.id,
        caseId: mask.hide(note.caseId),
        th: mask.hide(note.th),
        en: mask.hide(note.en),
      });
      if (admin) {
        setProposals([...proposeWording(note.aiTh, note.th), ...proposeWording(note.aiEn, note.en)]);
      }
      setNote({ ...note, id: stored.id, aiTh: note.th, aiEn: note.en });
      setMessage(t("บันทึกแล้ว โดยปิดข้อมูลภายในก่อนเก็บ", "Saved, with internal data hidden first"));
      await refresh();
    } catch (err) {
      setMessage(errorText(codeOf(err), t));
    }
    setBusy(false);
  };

  const teach = async (p: Proposal) => {
    try {
      setTeam(await api<TeamKnowledge>("team", "POST", { kind: "wording", ...p }));
      setProposals((all) => all.filter((x) => x !== p));
    } catch (err) {
      setMessage(errorText(codeOf(err), t));
    }
  };

  const openSaved = (n: SavedNote) => {
    if (busy) return;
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Analyst note</h1>
        <Link href="/note/brain" className="text-sm text-brand hover:underline">{t("ดูสมอง AI", "See the AI's brain")}</Link>
      </div>
      {admin && <Team t={t} team={team} onTeam={setTeam} />}
      {admin && <Gemini t={t} model={gemini.model} paid={gemini.paid} onChange={setGemini} />}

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
            "log ถูกวิเคราะห์ในเบราว์เซอร์นี้และข้อความ log ไม่ถูกส่งออกถ้าไม่กดปุ่ม Gemini ตอนกดบันทึก IP ภายใน อีเมล ชื่อผู้ใช้ และคำที่ต้องปิดจะถูกซ่อนก่อนเก็บ",
            "The log is analysed in this browser and its text is not sent out unless you press the Gemini button. When you save, internal IPs, emails, usernames and the words to hide are hidden first.",
          )}
        </p>
        <Button size="lg" disabled={!log.trim()} onClick={write}>
          {t("เขียน analyst note", "Write analyst note")}
        </Button>
      </section>

      <section ref={output} className="scroll-mt-4 space-y-3">
        <div role="status" className="min-h-5 text-sm">
          {message}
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
                readOnly={busy || !note[l]}
                className={`${FIELD} leading-relaxed`}
                value={note[l]}
                placeholder={l === "th" ? "โน้ตภาษาไทยจะแสดงที่นี่" : "The English note appears here"}
                onChange={(e) => setNote({ ...note, [l]: e.target.value })}
              />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="lg" disabled={!ready || busy} onClick={save}>
            {t("บันทึก", "Save")}
          </Button>
          {gemini.paid && (
            <Button size="lg" variant="outline" disabled={!ready || busy || !log.trim()} onClick={askGemini}>
              {t("ให้ Gemini ช่วยเขียน", "Ask Gemini to help")}
            </Button>
          )}
          <Button size="lg" variant="outline" disabled={!ready || busy || iocs.length === 0} onClick={checkIocs}>
            {t("ตรวจ IOC กับ VirusTotal", "Check IOCs with VirusTotal")}
          </Button>
          <CopyButton t={t} text={ready ? `${note.th}\n\n${"-".repeat(40)}\n\n${note.en}` : ""} label={t("คัดลอกทั้งคู่", "Copy both")} />
        </div>
        <p className="max-w-prose text-sm text-muted-foreground">
          {t(
            "การตรวจ IOC จะส่งเฉพาะ IP ภายนอก โดเมน และ hash (ไม่เกิน 4 รายการ) ไปยังแหล่งข้อมูลทั้งหมดของ CHECK ไม่ส่งข้อความ log",
            "Checking IOCs sends only outside IPs, domains and hashes (up to 4) to all of CHECK's sources, not the log text.",
          )}
          {gemini.paid &&
            t(
              " ปุ่ม Gemini ส่ง log และโน้ตไปที่ Google โดยซ่อน IP ภายใน อีเมล ชื่อผู้ใช้ ชื่อเครื่องที่อ่านได้ และคำที่ต้องปิดก่อน",
              " The Gemini button sends the log and note to Google, with internal IPs, emails, usernames, recognised host names and the words to hide hidden first.",
            )}
        </p>
        {proposals.length > 0 && (
          <div className="rounded-lg border border-border bg-card p-4">
            <h2 className="pb-2 text-sm font-semibold">
              {t("AI เรียนรู้จากที่คุณแก้: ใช้สำนวนนี้ทุกครั้งไหม เลือกเฉพาะข้อที่ไม่มีข้อมูลลูกค้า", "Learned from your edit: always use this wording? Pick only those with no customer data")}
            </h2>
            <ul>
              {proposals.map((p) => (
                <li key={p.from} className="flex items-center gap-3 border-t border-border py-2 text-sm">
                  <span className="min-w-0 flex-1 wrap-anywhere">{`"${p.from}" → "${p.to}"`}</span>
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
