"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { api, codeOf, errorText, type Lang, type T } from "@/components/NoteWriter/shared";
import { SCENARIOS, type Phrase, type TeamKnowledge } from "@/lib/note/engine";
import { judge, type Lesson } from "@/lib/note/trainer";

/** A free key allows only a few requests a minute. */
const GAP_MS = 7000;

type Candidate = Omit<Phrase, "id">;

type LessonOutcome = Readonly<{
  learned: Candidate[];
  rejected: number;
  studied: boolean;
  problem?: string;
}>;

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });

async function learnScenario(
  scenario: (typeof SCENARIOS)[number],
  learned: Phrase[],
  candidates: Candidate[],
  seen: Map<string, Set<string>>,
  t: T,
): Promise<LessonOutcome> {
  try {
    const exclude = [...(seen.get(scenario.id) ?? new Set<string>())];
    const lesson = await api<Lesson>("train", "POST", { scenario: scenario.id, exclude });
    const scenarioSeen = seen.get(scenario.id) ?? new Set<string>();
    for (const phrase of lesson.phrases) scenarioSeen.add(phrase);
    seen.set(scenario.id, scenarioSeen);

    const currentKnowledge: Phrase[] = [
      ...learned,
      ...candidates.map((candidate) => ({
        id: candidate.find,
        scenario: candidate.scenario,
        find: candidate.find,
      })),
    ];
    const result = judge(scenario.id, lesson, currentKnowledge);
    return {
      learned: result.learned.map((find) => ({ scenario: scenario.id, find })),
      rejected: result.rejected,
      studied: true,
    };
  } catch (err) {
    if (codeOf(err) === "bad_answer") return { learned: [], rejected: 0, studied: false };
    return {
      learned: [],
      rejected: 0,
      studied: false,
      problem: errorText(codeOf(err), t),
    };
  }
}

/** Has Gemini teach the AI, one or two passes across every scenario. */
export function Trainer({
  t,
  lang,
  team,
  onTeam,
}: Readonly<{ t: T; lang: Lang; team: TeamKnowledge; onTeam: (team: TeamKnowledge) => void }>) {
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");
  const [found, setFound] = useState<Candidate[]>([]);
  const stop = useRef<AbortController | null>(null);
  const learned = team.phrases ?? [];
  const nameOf = (id: string) => SCENARIOS.find((s) => s.id === id)?.name[lang] ?? id;

  const train = async (passes = 1) => {
    const control = new AbortController();
    stop.current = control;
    setRunning(true);
    setFound([]);
    let rejected = 0;
    let kept = 0;
    let problem = "";
    let studied = 0;
    let attempts = 0;
    const total = passes * SCENARIOS.length;
    const candidates: Candidate[] = [];
    const seen = new Map<string, Set<string>>();

    training:
    for (let pass = 0; pass < passes; pass++) {
      for (const scenario of SCENARIOS) {
        if (attempts > 0) await wait(GAP_MS, control.signal);
        if (control.signal.aborted) break training;
        setStatus(
          `${t("กำลังฝึก", "Training")} ${attempts + 1}/${total} · ${t("รอบ", "round")} ${pass + 1}/${passes}: ${scenario.name[lang]}`,
        );
        attempts++;
        const outcome = await learnScenario(scenario, learned, candidates, seen, t);
        if (outcome.problem) {
          problem = ` ${outcome.problem}`;
          break training;
        }
        rejected += outcome.rejected;
        if (!outcome.studied) continue;
        studied++;
        kept += outcome.learned.length;
        candidates.push(...outcome.learned);
        setFound([...candidates]);
      }
    }

    const rounds = passes > 1 ? t(`${passes} รอบ`, `${passes} rounds`) : t("หนึ่งรอบ", "one round");
    setStatus(
      t(
        `ฝึก ${rounds} ครบ ${studied} รอบหัวข้อ ผ่านการตรวจ ${kept} คำ ตัดทิ้ง ${rejected} คำ`,
        `Completed ${studied} topic rounds across ${rounds}. ${kept} phrases passed, ${rejected} thrown away.`,
      ) + problem,
    );
    setRunning(false);
  };

  const accept = async () => {
    try {
      onTeam(await api<TeamKnowledge>("team", "POST", { kind: "phrases", phrases: found }));
      setStatus(t(`สอนแล้ว ${found.length} คำ ดูคะแนนใหม่ด้านบน`, `Taught ${found.length} phrases. See the new score above.`));
      setFound([]);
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
          "ใช้ key ฟรีได้ เพราะส่งเฉพาะความรู้ที่เปิดเผยอยู่แล้ว ไม่ส่ง log โน้ต หรือข้อมูลลูกค้า Gemini สร้างเฉพาะตัวอย่าง cybersecurity แล้ว AI ของเราตรวจก่อนรับ ฝึกเชิงลึกทำ 2 รอบในทุกหัวข้อ ใช้เวลาประมาณ 10–20 นาที",
          "A free key is fine: only public knowledge is sent, never a log, note or customer data. Gemini generates cybersecurity examples only, and our AI checks them before keeping anything. Deep cyber training makes two passes over every topic and takes about 10 to 20 minutes.",
        )}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {running ? (
          <Button size="lg" variant="outline" onClick={() => stop.current?.abort()}>{t("หยุด", "Stop")}</Button>
        ) : (
          <>
            <Button size="lg" onClick={() => train()}>{t("เริ่มฝึก", "Start training")}</Button>
            <Button size="lg" variant="outline" onClick={() => train(2)}>{t("ฝึกไซเบอร์เชิงลึก ×2", "Deep cyber train ×2")}</Button>
          </>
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
