"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Nav } from "@/components/NoteWriter/Nav";
import { api, type Lang, type T } from "@/components/NoteWriter/shared";
import type { TeamKnowledge } from "@/lib/note/engine";
import {
  areas, practice, scoreOf, sitBlindExam, sitTrainingExam, type BlindResult, type Mark,
} from "@/lib/note/brain";
import rules from "@/note-ai/rules.json";
import { Brain3D } from "./Brain3D";
import { Network } from "./Network";
import { Trainer } from "./Trainer";

const STEP_MS = 450;

const MARK_COLOUR: Record<Mark, string> = {
  right: "bg-emerald-500",
  partial: "bg-sky-500",
  missed: "bg-red-500",
  "false-alarm": "bg-amber-500",
};

function markText(mark: Mark, t: T): string {
  const text: Record<Mark, string> = {
    right: t("ถูก", "Right"),
    partial: t("เห็น แต่ตัดสินไม่ตรง", "Seen, wrong verdict"),
    missed: t("มองไม่เห็น", "Missed"),
    "false-alarm": t("แจ้งผิด", "False alarm"),
  };
  return text[mark];
}

function Bar({ label, value, total, colour, note }: Readonly<{ label: string; value: number; total: number; colour: string; note: string }>) {
  const percent = total ? Math.round((value / total) * 100) : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-2xl font-semibold tabular-nums">
          {percent}%<span className="ml-2 text-sm font-normal text-muted-foreground">{value}/{total}</span>
        </span>
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none ${colour}`} style={{ width: `${percent}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

function Answers({ results, t, lang }: Readonly<{ results: BlindResult[]; t: T; lang: Lang }>) {
  return (
    <ul className="grid gap-x-8 md:grid-cols-2">
      {results.map((r) => (
        <li key={r.id} className="flex items-center gap-3 border-t border-border py-2 text-sm">
          <span className={`size-2.5 flex-none rounded-full ${MARK_COLOUR[r.mark]}`} />
          <span className="min-w-0 flex-1">{r.name[lang]}</span>
          <span className="text-end text-xs text-muted-foreground">{markText(r.mark, t)}</span>
        </li>
      ))}
    </ul>
  );
}

export function NoteBrain({ lang, admin }: Readonly<{ lang: Lang; admin: boolean }>) {
  const t: T = useCallback((th, en) => (lang === "th" ? th : en), [lang]);
  const [team, setTeam] = useState<TeamKnowledge>({ rules: [], wording: [], phrases: [] });
  const before = useMemo(() => scoreOf(sitBlindExam()), []);
  const results = useMemo(() => sitBlindExam(team.phrases), [team]);
  const training = useMemo(() => sitTrainingExam(team.phrases), [team]);
  const lessons = useMemo(() => practice(team.phrases), [team]);
  const groups = useMemo(() => areas(), []);
  // Starts complete, so the page reads without motion. Play runs it again.
  const [learning, setLearning] = useState<string[]>([]);
  const [done, setDone] = useState(results.length);
  const playing = done < results.length;

  useEffect(() => {
    api<TeamKnowledge>("team", "GET").then(setTeam, () => undefined);
  }, []);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setDone((n) => n + 1), STEP_MS);
    return () => clearTimeout(timer);
  }, [done, playing]);

  const seen = results.slice(0, done);
  const score = scoreOf(seen);
  const current = playing ? results[done] : null;
  let statusText = t("เขียว = จับได้ แดง = มองไม่เห็น น้ำเงิน = ข้อสอบลับยังไม่มีเรื่องนี้ จุดใหญ่ = ฝึกมามาก ทุกครั้งที่ฉลาดขึ้นจะมีเส้นโยงงอกเพิ่ม เส้นเข้าออกวิ่งตอนเรียนรู้หรือทำข้อสอบ ลากเพื่อหมุน", "Green = caught. Red = missed. Dark blue = not in the blind exam yet. Bigger dot = more practice. New links grow each time it learns. Lines run in and out while it learns or sits the exam. Drag to turn.");
  if (learning.length > 0) {
    const names = groups.flatMap((g) => g.scenarios).filter((x) => learning.includes(x.id)).map((x) => x.name[lang]);
    statusText = `${t("กำลังเรียนรู้", "Learning")}: ${names.join(", ")} · ${t("ฟ้า = ความรู้เข้า ทอง = คำถามออก", "Blue = knowledge in. Gold = questions out.")}`;
  } else if (current) {
    statusText = `${t("ข้อ", "Question")} ${done + 1}/${results.length}: ${current.name[lang]} · ${t("ฟ้า = log เข้า ทอง = คำตอบออก", "Blue = log in. Gold = answer out.")}`;
  }
  const known = groups.reduce((n, g) => n + g.scenarios.length, 0);

  return (
    <main data-no-translate className="mx-auto w-full max-w-7xl flex-1 space-y-8 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t("ผู้เชี่ยวชาญ AI ตอนนี้", "The AI specialist today")}</h1>
        <Nav t={t} here="brain" />
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button size="lg" disabled={playing} onClick={() => setDone(0)}>
            {t("เล่นการทำข้อสอบ", "Play the exam")}
          </Button>
          <p role="status" className="min-w-0 flex-1 text-sm text-muted-foreground">
            {statusText}
          </p>
        </div>
        <Brain3D groups={groups} lessons={lessons} seen={seen} current={current} learning={learning} lang={lang} />
        <details className="rounded-lg border border-border bg-card">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium">{t("ดูเป็นแผนผัง", "See it as a map")}</summary>
          <div className="px-4 pb-4">
            <Network groups={groups} lessons={lessons} seen={seen} current={current} lang={lang} />
          </div>
        </details>
      </section>

      <section className="grid gap-8 md:grid-cols-3">
        <Bar label={t("สังเกตเห็นการโจมตี", "Attacks noticed")} value={score.noticed} total={score.attacks} colour="bg-red-500" note={`${t("ข้อสอบลับที่ไม่เคยใช้ฝึก ยิ่งมากยิ่งดี", "Blind exam, never used in training. Higher is better.")} ${t("ก่อนสอนบนเว็บ", "Before teaching here")}: ${before.noticed}/${before.attacks}`} />
        <Bar label={t("แจ้งผิดกับเรื่องปกติ", "False alarms on normal activity")} value={score.falseAlarms} total={score.normals} colour="bg-amber-500" note={t("ยิ่งน้อยยิ่งดี", "Lower is better.") + ` ${t("ก่อนสอนบนเว็บ", "Before teaching here")}: ${before.falseAlarms}/${before.normals}`} />
        <Bar label={t("ตอบถูกทั้งข้อ", "Fully right answers")} value={score.right} total={score.total} colour="bg-emerald-500" note={t("รวมเรื่องปกติที่ตอบถูกว่าไม่มีอะไร", "Includes normal activity correctly left alone.")} />
      </section>

      {admin && <Trainer t={t} lang={lang} team={team} onTeam={setTeam} onLearning={setLearning} />}

      <section className="space-y-2">
        <h2 className="font-semibold">{t("ข้อสอบลับทีละข้อ", "The blind exam, question by question")}</h2>
        <Answers results={results} t={t} lang={lang} />
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">{t("กฎของ AI", "The AI's rules")}</h2>
        <ol className="grid gap-x-8 md:grid-cols-2">
          {rules.rules.map((r, i) => (
            <li key={r.id} className="space-y-1 border-t border-border py-3 text-sm">
              <p className="font-medium">{i + 1}. {r.rule[lang]}</p>
              <p className="text-muted-foreground">{r.how[lang]}</p>
            </li>
          ))}
        </ol>
      </section>

      <p className="max-w-prose text-sm text-muted-foreground">
        {t(
          `AI รู้จัก ${known} รูปแบบ และผ่านข้อสอบฝึก ${training.passed}/${training.total} ข้อ ตัวเลขนี้เต็มเสมอเพราะต้องผ่านครบถึงจะขึ้นเว็บ จึงไม่ใช่ความเก่งจริง ข้อสอบลับมีแค่ ${results.length} ข้อ ใช้ดูแนวโน้มได้ แต่ยังแทนงานจริงไม่ได้ คะแนนไม่รวม Gemini`,
          `The AI knows ${known} patterns and passes ${training.passed}/${training.total} training questions. That is always full marks, because it must pass before going live, so it does not show real skill. The blind exam has only ${results.length} questions: good for a trend, not a stand-in for real work. Scores leave Gemini out.`,
        )}
      </p>
    </main>
  );
}
