"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { api, codeOf, errorText, type Lang, type T } from "@/components/NoteWriter/shared";
import { SCENARIOS, type Phrase, type TeamKnowledge } from "@/lib/note/engine";
import { judge, type Lesson } from "@/lib/note/trainer";

/** A free key allows only a few requests a minute. */
const GAP_MS = 7000;
/** How long the brain shows phrases going in once they are saved. */
const TAUGHT_MS = 6000;

type Candidate = Omit<Phrase, "id">;

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });

/** Has Gemini teach the AI, one scenario at a time, for the admin to accept. */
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
  /** The scenarios being learned at this moment; empty when none is. */
  onLearning: (scenarios: string[]) => void;
}>) {
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");
  const [found, setFound] = useState<Candidate[]>([]);
  const stop = useRef<AbortController | null>(null);
  const learned = team.phrases ?? [];
  const nameOf = (id: string) => SCENARIOS.find((s) => s.id === id)?.name[lang] ?? id;

  const train = async () => {
    const control = new AbortController();
    stop.current = control;
    setRunning(true);
    setFound([]);
    let rejected = 0;
    let kept = 0;
    let problem = "";
    let studied = 0;
    for (const [i, scenario] of SCENARIOS.entries()) {
      if (i > 0) await wait(GAP_MS, control.signal);
      if (control.signal.aborted) break;
      setStatus(`${t("กำลังฝึก", "Training")} ${i + 1}/${SCENARIOS.length}: ${scenario.name[lang]}`);
      onLearning([scenario.id]);
      try {
        const lesson = await api<Lesson>("train", "POST", { scenario: scenario.id });
        const result = judge(scenario.id, lesson, learned);
        rejected += result.rejected;
        kept += result.learned.length;
        studied++;
        setFound((all) => [...all, ...result.learned.map((find) => ({ scenario: scenario.id, find }))]);
      } catch (err) {
        // One odd answer is skipped. Anything else would fail every time.
        if (codeOf(err) === "bad_answer") continue;
        problem = ` ${errorText(codeOf(err), t)}`;
        break;
      } finally {
        onLearning([]);
      }
    }
    setStatus(
      t(
        `ฝึกแล้ว ${studied} เรื่อง ผ่านการตรวจ ${kept} คำ ตัดทิ้ง ${rejected} คำ`,
        `Studied ${studied} topics. ${kept} phrases passed, ${rejected} thrown away.`,
      ) + problem,
    );
    setRunning(false);
  };

  const accept = async () => {
    try {
      onTeam(await api<TeamKnowledge>("team", "POST", { kind: "phrases", phrases: found }));
      setStatus(t(`สอนแล้ว ${found.length} คำ ดูคะแนนใหม่ด้านบน`, `Taught ${found.length} phrases. See the new score above.`));
      setFound([]);
      onLearning([...new Set(found.map((p) => p.scenario))]);
      setTimeout(() => onLearning([]), TAUGHT_MS);
    } catch (err) {
      setStatus(errorText(codeOf(err), t));
    }
  };
  const forget = async (id: string) => {
    try {
      onTeam(await api<TeamKnowledge>("team", "DELETE", { id }));
    } catch (err) {
      setStatus(errorText(codeOf(err), t));
    }
  };

  return (
    <section className="space-y-3 rounded-lg border border-border bg-card p-4">
      <h2 className="font-semibold">{t("ให้ Gemini ฝึก AI", "Have Gemini train the AI")}</h2>
      <p className="max-w-prose text-sm text-muted-foreground">
        {t(
          "ใช้ key ฟรีได้ เพราะส่งเฉพาะความรู้ที่เปิดเผยอยู่แล้ว ไม่ส่ง log โน้ต หรือข้อมูลลูกค้า Gemini แต่งตัวอย่างขึ้นเอง แล้ว AI ของเราตรวจก่อนรับ ใช้เวลาประมาณ 5–10 นาที",
          "A free key is fine: only knowledge that is already public is sent, never a log, note or customer data. Gemini invents examples and our AI checks them before keeping anything. Takes about 5 to 10 minutes.",
        )}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {running ? (
          <Button size="lg" variant="outline" onClick={() => stop.current?.abort()}>{t("หยุด", "Stop")}</Button>
        ) : (
          <Button size="lg" onClick={train}>{t("เริ่มฝึก", "Start training")}</Button>
        )}
        {!running && found.length > 0 && (
          <Button size="lg" onClick={accept}>{t(`สอน AI ${found.length} คำ`, `Teach ${found.length} phrases`)}</Button>
        )}
        <p role="status" className="min-w-0 flex-1 text-sm">{status}</p>
      </div>
      {found.length > 0 && (
        <ul className="grid gap-x-8 md:grid-cols-2">
          {found.map((p) => (
            <li key={`${p.scenario}:${p.find}`} className="flex items-center gap-3 border-t border-border py-2 text-sm">
              <span className="min-w-0 flex-1 wrap-anywhere">{nameOf(p.scenario)}: “{p.find}”</span>
              <Button variant="outline" disabled={running} onClick={() => setFound((all) => all.filter((x) => x !== p))}>{t("ไม่เอา", "Skip")}</Button>
            </li>
          ))}
        </ul>
      )}
      {learned.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">{t(`คำที่สอนแล้ว ${learned.length} คำ`, `${learned.length} phrases taught`)}</summary>
          <ul className="grid gap-x-8 pt-2 md:grid-cols-2">
            {learned.map((p) => (
              <li key={p.id} className="flex items-center gap-3 border-t border-border py-2 text-sm">
                <span className="min-w-0 flex-1 wrap-anywhere">{nameOf(p.scenario)}: “{p.find}”</span>
                <Button variant="outline" onClick={() => forget(p.id)}>{t("ลบ", "Delete")}</Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
