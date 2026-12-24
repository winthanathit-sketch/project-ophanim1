"use client";

import { useEffect, useState } from "react";
import { Nav } from "@/components/NoteWriter/Nav";
import { api, codeOf, errorText, FIELD, type Lang, type T } from "@/components/NoteWriter/shared";
import { Button } from "@/components/ui/button";
import { answer, isGeneral, QUESTION_MAX, TOPICS, type Answer } from "@/lib/note/ask";
import type { Bilingual } from "@/lib/note/engine";
import { createMasker } from "@/lib/note/mask";
import { parseLog } from "@/lib/note/parse";

interface Turn {
  id: number;
  question: string;
  own: Answer[];
  gemini?: Bilingual;
  status: string;
}
interface Gemini {
  model: string | null;
  paid: boolean;
}

const EXAMPLES = ["incident-response", "mfa", "backup", "pdpa", "log-sources", "true-false-positive"];

/** The same answer in Thai and English, side by side. */
function Pair({ text }: Readonly<{ text: Bilingual }>) {
  return (
    <div className="grid gap-x-8 gap-y-3 md:grid-cols-2">
      <p className="whitespace-pre-line text-sm leading-relaxed wrap-anywhere" lang="th">{text.th}</p>
      <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground wrap-anywhere" lang="en">{text.en}</p>
    </div>
  );
}

function TurnCard({ turn, t, lang, canAsk, onGemini }: Readonly<{ turn: Turn; t: T; lang: Lang; canAsk: boolean; onGemini: (turn: Turn) => void }>) {
  return (
    <article className="space-y-4 rounded-lg border border-border bg-card p-4">
      <h2 className="font-semibold wrap-anywhere">{turn.question}</h2>
      {turn.own.map((a) => (
        <section key={a.id} className="space-y-2 border-t border-border pt-3">
          <h3 className="text-sm font-medium text-brand">{a.title[lang]}</h3>
          <Pair text={a.text} />
        </section>
      ))}
      {turn.own.length === 0 && !turn.gemini && (
        <p className="text-sm text-muted-foreground">
          {t("AI ของเรายังไม่รู้เรื่องนี้ ลองใช้คำอื่น หรือถาม Gemini", "Our AI does not know this yet. Try other words, or ask Gemini.")}
        </p>
      )}
      {turn.gemini && (
        <section className="space-y-2 border-t border-border pt-3">
          <h3 className="text-sm font-medium text-brand">{t("จาก Gemini ตรวจสอบก่อนนำไปใช้", "From Gemini. Check before you rely on it")}</h3>
          <Pair text={turn.gemini} />
        </section>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {canAsk && !turn.gemini && (
          <Button variant="outline" size="lg" disabled={turn.status === "busy"} onClick={() => onGemini(turn)}>
            {t("ถาม Gemini เพิ่ม", "Ask Gemini too")}
          </Button>
        )}
        <p role="status" className="text-sm text-muted-foreground">
          {turn.status === "busy" ? t("Gemini กำลังตอบ…", "Gemini is answering…") : turn.status && errorText(turn.status, t)}
        </p>
      </div>
    </article>
  );
}

export function NoteAsk({ lang }: Readonly<{ lang: Lang }>) {
  const t: T = (th, en) => (lang === "th" ? th : en);
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [gemini, setGemini] = useState<Gemini>({ model: null, paid: false });

  useEffect(() => {
    api<Gemini>("gemini", "GET").then(setGemini, () => undefined);
  }, []);

  const change = (id: number, part: Partial<Turn>) =>
    setTurns((all) => all.map((x) => (x.id === id ? { ...x, ...part } : x)));

  const askGemini = async (turn: Turn) => {
    // The server checks this too. Here it saves sending the text at all.
    if (!gemini.paid && !isGeneral(turn.question)) {
      change(turn.id, { status: "general_only" });
      return;
    }
    const mask = createMasker(parseLog(turn.question).hosts.join(","));
    change(turn.id, { status: "busy" });
    try {
      const reply = await api<Bilingual>("ask", "POST", { question: mask.hide(turn.question) });
      change(turn.id, { status: "", gemini: { th: mask.show(reply.th), en: mask.show(reply.en) } });
    } catch (err) {
      change(turn.id, { status: codeOf(err) });
    }
  };

  const ask = (text: string) => {
    const asked = text.trim();
    if (!asked) return;
    const turn: Turn = { id: Date.now(), question: asked, own: answer(asked), status: "" };
    setTurns((all) => [turn, ...all]);
    setQuestion("");
  };

  return (
    <main data-no-translate className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t("ถามผู้เชี่ยวชาญ Cyber security", "Ask the security specialist")}</h1>
        <Nav t={t} here="ask" />
      </div>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
      >
        <label htmlFor="ask-question" className="block text-sm font-medium">{t("คำถามด้าน Cyber security", "Your cyber security question")}</label>
        <textarea
          id="ask-question"
          rows={3}
          maxLength={QUESTION_MAX}
          className={FIELD}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              ask(question);
            }
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="lg" disabled={!question.trim()}>{t("ถาม", "Ask")}</Button>
          {TOPICS.filter((x) => EXAMPLES.includes(x.id)).map((x) => (
            <Button key={x.id} type="button" variant="outline" onClick={() => ask(x.title[lang])}>{x.title[lang]}</Button>
          ))}
        </div>
        <p className="max-w-prose text-sm text-muted-foreground">
          {t(
            "AI ของเราตอบในเบราว์เซอร์นี้ คำถามจะไปถึง Google เมื่อกดถาม Gemini เท่านั้น ถ้าใช้ key ฟรีจะถามได้เฉพาะเรื่องทั่วไปที่ไม่มี IP โดเมน หรือชื่อบัญชี คำถามไม่ถูกบันทึก",
            "Our AI answers in this browser. A question reaches Google only when you press Ask Gemini. With a free key, only general questions with no IP, domain or account name are allowed. Questions are not saved.",
          )}
        </p>
      </form>
      {turns.map((turn) => (
        <TurnCard key={turn.id} turn={turn} t={t} lang={lang} canAsk={gemini.model !== null} onGemini={askGemini} />
      ))}
    </main>
  );
}
