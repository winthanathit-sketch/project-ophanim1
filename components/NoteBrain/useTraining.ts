import { useCallback, useEffect, useRef, useState } from "react";
import { api, codeOf, errorText, type T } from "@/components/NoteWriter/shared";
import { SCENARIOS, type Phrase, type TeamKnowledge } from "@/lib/note/engine";
import { goesOn, lessonsLeft, nextSlow, type Done } from "@/lib/note/orders";

/** A free key allows only a few requests a minute. */
const GAP_MS = 7000;
/** How long the brain shows phrases going in once they are saved. */
const TAUGHT_MS = 6000;
const AUTO_KEY = "note-train-auto";

export interface LessonRequest {
  scenario: string;
  order?: string;
}
interface Progress {
  waiting: Phrase[];
  done: Done;
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });

/** On unless this browser turned it off. Storage can be missing. */
function readAuto(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) !== "off";
  } catch {
    return true;
  }
}
function writeAuto(on: boolean) {
  try {
    localStorage.setItem(AUTO_KEY, on ? "on" : "off");
  } catch {
    // It only lasts for this visit then.
  }
}

const lessonsOf = (done: Done): LessonRequest[] => lessonsLeft(done).map((o) => ({ scenario: o.scenario, order: o.id }));

interface Options {
  t: T;
  onTeam: (team: TeamKnowledge) => void;
  /** The scenarios being learned at this moment; empty when none is. */
  onLearning: (scenarios: string[]) => void;
}

/** Runs Gemini's lessons one at a time. The orders in git start by themselves
 *  when the key is free; a billed key waits for a press, since it costs. */
export function useTraining({ t, onTeam, onLearning }: Options) {
  const [progress, setProgress] = useState<Progress>({ waiting: [], done: {} });
  const [running, setRunning] = useState(false);
  const [auto, setAuto] = useState(true);
  const [status, setStatus] = useState("");
  const stop = useRef<AbortController | null>(null);

  const run = useCallback(
    async (lessons: LessonRequest[]) => {
      if (stop.current || lessons.length === 0) return;
      const control = new AbortController();
      stop.current = control;
      setRunning(true);
      const total = { studied: 0, kept: 0, rejected: 0, skipped: 0 };
      /** The failure's code, or "" when the lesson went well. */
      const study = async (lesson: LessonRequest): Promise<string> => {
        onLearning([lesson.scenario]);
        try {
          const body = lesson.order ? { order: lesson.order } : { scenario: lesson.scenario };
          const { kept, rejected, ...now } = await api<Progress & { kept: number; rejected: number }>("train", "POST", body);
          total.studied++;
          total.kept += kept;
          total.rejected += rejected;
          setProgress(now);
          return "";
        } catch (err) {
          total.skipped++;
          return codeOf(err);
        } finally {
          onLearning([]);
        }
      };
      let slow = 0;
      let problem = "";
      for (const [i, lesson] of lessons.entries()) {
        if (i > 0) await wait(GAP_MS, control.signal);
        if (control.signal.aborted) break;
        setStatus(`${t("กำลังฝึกบทที่", "Training lesson")} ${i + 1}/${lessons.length}`);
        const code = await study(lesson);
        slow = nextSlow(code, slow);
        if (goesOn(code, slow)) continue;
        problem = ` ${errorText(code, t)}`;
        break;
      }
      stop.current = null;
      setRunning(false);
      setStatus(
        t(
          `ฝึกแล้ว ${total.studied} บท ผ่านการตรวจ ${total.kept} คำ ตัดทิ้ง ${total.rejected} คำ ไม่สำเร็จ ${total.skipped} บท`,
          `Finished ${total.studied} lessons. ${total.kept} phrases passed, ${total.rejected} thrown away, ${total.skipped} lessons did not finish.`,
        ) + problem,
      );
    },
    [t, onLearning],
  );

  // Only the first look at the page may start the orders by itself.
  const started = useRef(false);
  const gone = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const start = async () => {
      const on = readAuto();
      setAuto(on);
      const [now, gemini] = await Promise.all([
        api<Progress>("train", "GET"),
        api<{ model: string | null; paid: boolean }>("gemini", "GET"),
      ]);
      setProgress(now);
      if (!gone.current && on && gemini.model && !gemini.paid) await run(lessonsOf(now.done));
    };
    start().catch((err) => setStatus(errorText(codeOf(err), t)));
  }, [run, t]);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      stop.current?.abort();
    };
  }, []);

  const decide = async (phrases: Phrase[], accept: boolean) => {
    const ids = phrases.map((p) => p.id);
    try {
      onTeam(await api<TeamKnowledge>("team", "POST", { kind: "phrases", ids, accept }));
      setProgress((p) => ({ ...p, waiting: p.waiting.filter((w) => !ids.includes(w.id)) }));
      if (!accept) return;
      setStatus(t(`สอนแล้ว ${ids.length} คำ ดูคะแนนใหม่ด้านบน`, `Taught ${ids.length} phrases. See the new score above.`));
      onLearning([...new Set(phrases.map((p) => p.scenario))]);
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

  return {
    ...progress,
    left: lessonsLeft(progress.done).length,
    running,
    status,
    auto,
    switchAuto: (on: boolean) => {
      writeAuto(on);
      setAuto(on);
    },
    followOrders: () => run(lessonsOf(progress.done)),
    trainAll: () => run(SCENARIOS.map((s) => ({ scenario: s.id }))),
    stop: () => stop.current?.abort(),
    decide,
    forget,
  };
}
