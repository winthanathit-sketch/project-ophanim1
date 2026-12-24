"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Lang } from "@/components/NoteWriter/shared";
import type { Area, BlindResult } from "@/lib/note/brain";
import { buildBrain, placePorts, placeSpots } from "@/lib/note/brain3d";
import { brainRenderer } from "./gl";
import { coloursOf, paint, type Spot, type View } from "./paint";
import { stateOf } from "./state";

const HEIGHT = 520;
/** A three-quarter view, which shows both halves and the side. */
const START = 0.62;
const PITCH = 0.18;
const SWAY = 0.4;
const SWAY_SPEED = 0.45;
const MAX_PITCH = 0.9;

interface Props {
  groups: Area[];
  lessons: Map<string, number>;
  seen: BlindResult[];
  current: BlindResult | null;
  /** Scenarios being learned right now. Only these have lines. */
  learning: string[];
  lang: Lang;
}

/** The AI as a 3D brain, each part coloured by how well it knows one thing,
 *  with light running in and out only while it learns. It sways by itself and can be dragged.
 *  The flat map below it says the same thing in words. */
export function Brain3D({ groups, lessons, seen, current, learning, lang }: Readonly<Props>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scenarios = useMemo(() => groups.flatMap((g) => g.scenarios), [groups]);
  const places = useMemo(() => placeSpots(scenarios.length), [scenarios]);
  const mesh = useMemo(() => buildBrain(places), [places]);
  const ports = useMemo(() => placePorts(places, START, PITCH), [places]);
  const active = current ? [...current.should, ...current.saw] : [];
  const spots: Spot[] = scenarios.map((s) => ({
    label: s.name[lang].replace(/\s*\(.*\)$/, ""),
    state: stateOf(s.id, seen),
    active: active.includes(s.id),
    learning: learning.includes(s.id),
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
    const view: View = { yaw: START, pitch: PITCH, width: 0, height: HEIGHT, time: 0 };
    let frame = 0;
    let last = 0;
    // Turned by hand. The sway is added on top, so its lines stay on their own side.
    let turned = START;
    let visible = true;
    let drag: { x: number; y: number } | null = null;

    const renderer = brainRenderer(mesh);
    let ratio = 1;

    const draw = () => {
      if (view.width === 0) return;
      const now = latest.current;
      const brain = renderer?.draw(view, ratio, coloursOf(now)) ?? null;
      paint(c, view, { mesh, places, ports, spots: now, brain });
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
      ratio = Math.min(2, devicePixelRatio || 1);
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
      renderer?.dispose();
      size.disconnect();
      seenOnScreen.disconnect();
      still.removeEventListener("change", run);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, [mesh, places, ports]);

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={lang === "th" ? "สมอง AI แบบสามมิติ มีเส้นวิ่งเข้าออกตอนเรียนรู้ ลากเพื่อหมุน" : "The AI's brain in 3D, with lines running in and out while it learns. Drag to turn it"}
      className="block w-full cursor-grab touch-pan-y rounded-lg border border-border bg-[#060a16] active:cursor-grabbing"
      style={{ height: HEIGHT }}
    />
  );
}
