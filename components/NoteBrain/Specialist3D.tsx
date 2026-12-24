"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Lang } from "@/components/NoteWriter/shared";
import type { Area, BlindResult } from "@/lib/note/brain";
import { buildSpecialist } from "@/lib/note/specialist3d";
import { paint, type Spot, type View } from "./paint";
import { stateOf } from "./state";

const HEIGHT = 520;
const SWAY = 0.5;
const SWAY_SPEED = 0.45;
const MAX_PITCH = 0.9;

interface Props {
  groups: Area[];
  lessons: Map<string, number>;
  seen: BlindResult[];
  current: BlindResult | null;
  lang: Lang;
}

/** The AI as a security specialist with its knowledge floating round it. It
 *  sways by itself and can be dragged. The
 *  flat map below it says the same thing in words. */
export function Specialist3D({ groups, lessons, seen, current, lang }: Readonly<Props>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scenarios = useMemo(() => groups.flatMap((g) => g.scenarios), [groups]);
  const shape = useMemo(() => buildSpecialist(scenarios.length), [scenarios]);
  const active = current ? [...current.should, ...current.saw] : [];
  const spots: Spot[] = scenarios.map((s) => ({
    label: s.name[lang].replace(/\s*\(.*\)$/, ""),
    state: stateOf(s.id, seen),
    active: active.includes(s.id),
    strength: Math.min(1, (lessons.get(s.id) ?? 0) / 8),
  }));
  // The drawing loop reads these, so a new answer never restarts the turning.
  const latest = useRef(spots);
  const redraw = useRef<() => void>(() => undefined);
  useEffect(() => {
    latest.current = spots;
    redraw.current();
  });

  useEffect(() => {
    const el = canvas.current;
    const c = el?.getContext("2d");
    if (!el || !c) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const view: View = { yaw: 0.25, pitch: 0.05, width: 0, height: HEIGHT, time: 0 };
    let frame = 0;
    let last = 0;
    // Turned by hand. The sway is added on top, so the face keeps coming back.
    let turned = 0;
    let visible = true;
    let drag: { x: number; y: number } | null = null;

    const draw = () => {
      if (view.width > 0) paint(c, view, shape, latest.current);
    };
    const tick = (now: number) => {
      const step = Math.min(0.05, (now - last) / 1000);
      last = now;
      view.time += step;
      view.yaw = turned + SWAY * Math.sin(view.time * SWAY_SPEED);
      draw();
      frame = requestAnimationFrame(tick);
    };
    const run = () => {
      cancelAnimationFrame(frame);
      if (visible && !still.matches) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      } else {
        draw();
      }
    };
    redraw.current = () => {
      if (still.matches) draw();
    };

    const size = new ResizeObserver(([entry]) => {
      const ratio = Math.min(2, devicePixelRatio || 1);
      view.width = entry.contentRect.width;
      el.width = Math.round(view.width * ratio);
      el.height = Math.round(HEIGHT * ratio);
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw();
    });
    const seenOnScreen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      run();
    });
    const down = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      turned += (e.clientX - drag.x) * 0.008;
      view.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, view.pitch + (e.clientY - drag.y) * 0.006));
      drag = { x: e.clientX, y: e.clientY };
      if (still.matches) {
        view.yaw = turned;
        draw();
      }
    };
    const up = () => {
      drag = null;
    };
    size.observe(el);
    seenOnScreen.observe(el);
    still.addEventListener("change", run);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      seenOnScreen.disconnect();
      still.removeEventListener("change", run);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, [shape]);

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={lang === "th" ? "ผู้เชี่ยวชาญ AI แบบสามมิติ ลากเพื่อหมุน" : "The AI specialist in 3D. Drag to turn it"}
      className="block w-full cursor-grab touch-pan-y rounded-lg border border-border bg-[#060a16] active:cursor-grabbing"
      style={{ height: HEIGHT }}
    />
  );
}
