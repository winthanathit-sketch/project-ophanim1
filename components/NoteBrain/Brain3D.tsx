"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Lang } from "@/components/NoteWriter/shared";
import type { Area, BlindResult } from "@/lib/note/brain";
import { buildBrain, grow } from "@/lib/note/brain3d";
import { paint, type Spot, type View } from "./paint";
import { stateOf } from "./state";

const HEIGHT = 520;
const SPIN = 0.2;
const MAX_PITCH = 0.9;
/** Seconds the brain takes to put itself together when the page opens. */
const BUILD_S = 6;
/** A device this slow for this many frames gets the plain picture. */
const SLOW_S = 0.04;
const SLOW_FRAMES = 45;

interface Props {
  groups: Area[];
  lessons: Map<string, number>;
  seen: BlindResult[];
  current: BlindResult | null;
  /** Scenarios being learned right now. */
  learning: string[];
  lang: Lang;
}

/** The AI as a net in the shape of a brain, each part coloured by how well it
 *  knows one thing. It puts itself together when the page opens,
 *  and grows a few more links with every lesson. Signals always run along the threads; lines run in and out
 *  only while it learns or answers. It turns by itself and can be dragged. The
 *  flat map below it says the same thing in words. */
export function Brain3D({ groups, lessons, seen, current, learning, lang }: Readonly<Props>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scenarios = useMemo(() => groups.flatMap((g) => g.scenarios), [groups]);
  const shape = useMemo(() => buildBrain(scenarios.length), [scenarios]);
  const active = current ? [...current.should, ...current.saw] : [];
  const spots: Spot[] = scenarios.map((s) => ({
    label: s.name[lang].replace(/\s*\(.*\)$/, ""),
    state: stateOf(s.id, seen),
    active: active.includes(s.id),
    learning: learning.includes(s.id),
    strength: Math.min(1, (lessons.get(s.id) ?? 0) / 8),
    lessons: lessons.get(s.id) ?? 0,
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
    const view: View = { yaw: 0.7, pitch: 0.18, width: 0, height: HEIGHT, time: 0, built: still.matches ? 1 : 0, grown: shape.links.map(() => 0), rich: true };
    let slow = 0;
    let frame = 0;
    let last = 0;
    let visible = true;
    let drag: { x: number; y: number } | null = null;

    /** Each part grows towards the links its lessons are worth. */
    const growLinks = (seconds: number) => {
      view.grown = view.grown.map((n, i) => grow(n, latest.current[i]?.lessons ?? 0, shape.links[i].length, seconds));
    };
    const draw = () => {
      if (still.matches) growLinks(Infinity);
      if (view.width > 0) paint(c, view, shape, latest.current);
    };
    const tick = (now: number) => {
      // The first frame can carry a time from just before run() was called.
      const step = Math.max(0, Math.min(0.05, (now - last) / 1000));
      slow = Math.max(0, slow + (step > SLOW_S ? 1 : -1));
      if (slow > SLOW_FRAMES) view.rich = false;
      last = now;
      view.time += step;
      view.built = Math.min(1, view.built + step / BUILD_S);
      if (view.built === 1) growLinks(step);
      if (!drag) view.yaw += step * SPIN;
      draw();
      frame = requestAnimationFrame(tick);
    };
    const run = () => {
      cancelAnimationFrame(frame);
      if (visible && !still.matches) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      } else {
        if (still.matches) view.built = 1;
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
      view.yaw += (e.clientX - drag.x) * 0.008;
      view.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, view.pitch + (e.clientY - drag.y) * 0.006));
      drag = { x: e.clientX, y: e.clientY };
      if (still.matches) draw();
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
      aria-label={lang === "th" ? "สมอง AI แบบสามมิติ มีเส้นวิ่งเข้าออกตอนเรียนรู้และทำข้อสอบ ลากเพื่อหมุน" : "The AI's brain in 3D, with lines running in and out while it learns or answers. Drag to turn it"}
      className="block w-full cursor-grab touch-pan-y rounded-lg border border-border bg-[#060a16] active:cursor-grabbing"
      style={{ height: HEIGHT }}
    />
  );
}
