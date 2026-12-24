"use client";

import { Button } from "@/components/ui/button";
import type { Lang, T } from "@/components/NoteWriter/shared";
import { SCENARIOS, type Phrase, type TeamKnowledge } from "@/lib/note/engine";
import { ORDERS, type Done } from "@/lib/note/orders";
import { useTraining } from "./useTraining";

const TEACHER = { claude: "Claude", gpt: "GPT" };

const nameOf = (id: string, lang: Lang) => SCENARIOS.find((s) => s.id === id)?.name[lang] ?? id;

/** Phrases with one button each. */
function Phrases({
  phrases,
  lang,
  action,
  onAction,
}: Readonly<{ phrases: Phrase[]; lang: Lang; action: string; onAction: (phrase: Phrase) => void }>) {
  return (
    <ul className="grid gap-x-8 pt-2 md:grid-cols-2">
      {phrases.map((p) => (
        <li key={p.id} className="flex items-center gap-3 border-t border-border py-2 text-sm">
          <span className="min-w-0 flex-1 wrap-anywhere">{nameOf(p.scenario, lang)}: “{p.find}”</span>
          <Button variant="outline" onClick={() => onAction(p)}>{action}</Button>
        </li>
      ))}
    </ul>
  );
}

function Orders({ t, lang, done }: Readonly<{ t: T; lang: Lang; done: Done }>) {
  return (
    <details>
      <summary className="cursor-pointer text-sm font-medium">{t(`ใบสั่งฝึก ${ORDERS.length} ใบ`, `${ORDERS.length} training orders`)}</summary>
      <ul className="grid gap-x-8 pt-2 md:grid-cols-2">
        {ORDERS.map((o) => (
          <li key={o.id} className="space-y-1 border-t border-border py-2 text-sm">
            <p className="flex justify-between gap-3">
              <span className="font-medium">{TEACHER[o.by]}: {nameOf(o.scenario, lang)}</span>
              <span className="tabular-nums text-muted-foreground">{Math.min(done[o.id] ?? 0, o.rounds)}/{o.rounds}</span>
            </p>
            <p className="text-muted-foreground" lang="en">{o.teach}</p>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Has Gemini teach the AI what Claude and GPT ordered, for the admin to
 *  accept. */
export function Trainer({
  t,
  lang,
  team,
  onTeam,
  onLearning,
}: Readonly<{
  t: T;
  lang: Lang;
  team: TeamKnowledge;
  onTeam: (team: TeamKnowledge) => void;
  onLearning: (scenarios: string[]) => void;
}>) {
  const training = useTraining({ t, onTeam, onLearning });
  const { waiting, running, left } = training;
  const learned = team.phrases ?? [];

  return (
    <section className="space-y-3 rounded-lg border border-border bg-card p-4">
      <h2 className="font-semibold">{t("Gemini ฝึก AI ตามคำสั่งของ Claude และ GPT", "Gemini trains the AI on orders from Claude and GPT")}</h2>
      <p className="max-w-prose text-sm text-muted-foreground">
        {t(
          "เมื่อเปิดหน้านี้ Gemini จะทำตามใบสั่งที่เหลือเองทีละบท ใช้ key ฟรีได้ เพราะส่งเฉพาะความรู้ที่เปิดเผยอยู่แล้ว ไม่ส่ง log โน้ต หรือข้อมูลลูกค้า คำที่ผ่านการตรวจจะรอคุณอนุมัติ ปิดหน้านี้แล้วจะหยุด เปิดใหม่จะทำต่อ",
          "While this page is open, Gemini works through the remaining orders one lesson at a time. A free key is fine: only knowledge that is already public is sent, never a log, note or customer data. Phrases that pass the check wait for you. Closing the page stops it, and opening it again carries on.",
        )}
      </p>
      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-current" checked={training.auto} onChange={(e) => training.switchAuto(e.target.checked)} />
        {t("เริ่มเองเมื่อเปิดหน้านี้ (เฉพาะ key ฟรี)", "Start by itself when this page opens (free key only)")}
      </label>
      <div className="flex flex-wrap items-center gap-3">
        {running && <Button size="lg" variant="outline" onClick={training.stop}>{t("หยุด", "Stop")}</Button>}
        {!running && left > 0 && <Button size="lg" onClick={training.followOrders}>{t(`ทำตามใบสั่ง เหลือ ${left} บท`, `Follow the orders, ${left} lessons left`)}</Button>}
        {!running && <Button size="lg" variant="outline" onClick={training.trainAll}>{t("ฝึกทุกเรื่อง", "Train every topic")}</Button>}
        <p role="status" className="min-w-0 flex-1 text-sm">{training.status}</p>
      </div>
      {waiting.length > 0 && (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-sm font-medium">{t(`รอคุณอนุมัติ ${waiting.length} คำ`, `${waiting.length} phrases wait for you`)}</h3>
            <Button onClick={() => training.decide(waiting, true)}>{t(`สอน AI ${waiting.length} คำ`, `Teach ${waiting.length} phrases`)}</Button>
          </div>
          <Phrases phrases={waiting} lang={lang} action={t("ไม่เอา", "Skip")} onAction={(p) => training.decide([p], false)} />
        </div>
      )}
      <Orders t={t} lang={lang} done={training.done} />
      {learned.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">{t(`คำที่สอนแล้ว ${learned.length} คำ`, `${learned.length} phrases taught`)}</summary>
          <Phrases phrases={learned} lang={lang} action={t("ลบ", "Delete")} onAction={(p) => training.forget(p.id)} />
        </details>
      )}
    </section>
  );
}
