/**
 * What surrounds the brain: far dust, a projector floor, rings that turn round
 * it, a scan that passes through, and a soft bloom over all of it.
 */
import { project, type Point3, type Projected } from "@/lib/note/brain3d";
import type { View } from "./paint";

const CYAN = "90,220,255";
const VIOLET = "150,120,255";
const FLOOR_Y = -1.02;
const TURN = Math.PI * 2;

/** A repeatable number from 0 to 1 for each whole number. */
const chance = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const DUST: Point3[] = Array.from({ length: 170 }, (_, i) => {
  const angle = chance(i) * TURN;
  const r = 1.3 + chance(i + 500) * 1.5;
  return { x: Math.cos(angle) * r, y: (chance(i + 900) - 0.5) * 2.6, z: Math.sin(angle) * r };
});

const place = (p: Point3, view: View): Projected => project(p, view.yaw, view.pitch, view.width, view.height);

/** Coloured light far behind, and dust drifting slowly up. */
export function drawBackdrop(c: CanvasRenderingContext2D, view: View) {
  const { width, height, time, built } = view;
  for (const [x, y, rgb] of [[0.24, 0.3, VIOLET], [0.78, 0.62, CYAN]] as const) {
    const g = c.createRadialGradient(width * x, height * y, 0, width * x, height * y, width * 0.42);
    g.addColorStop(0, `rgba(${rgb},${0.055 * built})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g;
    c.fillRect(0, 0, width, height);
  }
  for (const [i, d] of DUST.entries()) {
    const y = ((d.y + 1.3 + time * (0.015 + chance(i) * 0.03)) % 2.6) - 1.3;
    const p = place({ ...d, y }, view);
    const size = 0.6 + p.depth * 1.5;
    const twinkle = 0.55 + 0.45 * Math.sin(time * 1.3 + i * 2.1);
    c.fillStyle = `rgba(${i % 3 ? CYAN : VIOLET},${(0.08 + p.depth * 0.4) * twinkle})`;
    c.fillRect(p.x, p.y, size, size);
  }
}

interface Ring {
  /** The point of the ring at an angle. */
  at: (angle: number) => Point3;
  /** Lit stretches, as the start and length of each in turns. */
  parts: [number, number][];
  rgb: string;
  alpha: number;
  width: number;
}

const SHADES = 5;
/** Part of a ring, on the near or the far side of the brain, or all of it. */
function strokeRing(c: CanvasRenderingContext2D, view: View, ring: Ring, near: boolean | null) {
  // One path for each shade, since a stroke for each piece would be slow.
  const paths = Array.from({ length: SHADES }, () => new Path2D());
  for (const [start, length] of ring.parts) {
    const steps = Math.max(1, Math.ceil(length * 96));
    let from = place(ring.at(start * TURN), view);
    for (let k = 1; k <= steps; k++) {
      const to = place(ring.at((start + (length * k) / steps) * TURN), view);
      if (near === null || to.depth > 0.5 === near) {
        const path = paths[Math.min(SHADES - 1, Math.floor(to.depth * SHADES))];
        path.moveTo(from.x, from.y);
        path.lineTo(to.x, to.y);
      }
      from = to;
    }
  }
  c.lineWidth = ring.width;
  for (const [i, path] of paths.entries()) {
    c.strokeStyle = `rgba(${ring.rgb},${ring.alpha * (0.3 + (0.7 * (i + 1)) / SHADES)})`;
    c.stroke(path);
  }
}

const flatRing = (r: number, y: number) => (a: number): Point3 => ({ x: Math.cos(a) * r, y, z: Math.sin(a) * r });
/** A ring leaning to one side. */
const leaning = (r: number, tilt: number, way: number) => (a: number): Point3 => {
  const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
  return { x: x * Math.cos(tilt), y: x * Math.sin(tilt) * way + 0.05, z };
};
const dashes = (count: number, share: number, turn: number): [number, number][] =>
  Array.from({ length: count }, (_, i) => [i / count + turn, share / count]);

/** The projector the brain floats over: turning circles, and light going up. */
export function drawFloor(c: CanvasRenderingContext2D, view: View) {
  const { time, built } = view;
  const pulse = 0.8 + 0.2 * Math.sin(time * 2);
  const rings: Ring[] = [
    { at: flatRing(0.36, FLOOR_Y), parts: [[0, 1]], rgb: CYAN, alpha: 0.7 * pulse, width: 1.2 },
    { at: flatRing(0.47, FLOOR_Y), parts: dashes(24, 0.5, time * 0.03), rgb: CYAN, alpha: 0.45, width: 1 },
    { at: flatRing(0.6, FLOOR_Y), parts: dashes(3, 0.72, -time * 0.06), rgb: VIOLET, alpha: 0.55, width: 1.4 },
    { at: flatRing(0.66, FLOOR_Y), parts: dashes(72, 0.25, time * 0.015), rgb: CYAN, alpha: 0.4, width: 2 },
  ];
  for (const ring of rings) strokeRing(c, view, { ...ring, alpha: ring.alpha * built }, null);
  const [foot, top] = [place({ x: 0, y: FLOOR_Y, z: 0 }, view), place({ x: 0, y: -0.3, z: 0 }, view)];
  const half = place(flatRing(0.36, FLOOR_Y)(view.yaw), view).x - foot.x;
  const beam = c.createLinearGradient(0, foot.y, 0, top.y);
  beam.addColorStop(0, `rgba(${CYAN},${0.06 * built * pulse})`);
  beam.addColorStop(1, `rgba(${CYAN},0)`);
  c.fillStyle = beam;
  // Narrower beams inside wider ones, so the sides are soft.
  for (const w of [1, 0.8, 0.6, 0.4, 0.2]) {
    c.beginPath();
    c.ellipse(foot.x, foot.y, half * w, half * w * Math.abs(Math.sin(view.pitch)), 0, 0, Math.PI);
    c.lineTo(top.x - half * w * 2, top.y);
    c.lineTo(top.x + half * w * 2, top.y);
    c.fill();
  }
}

/** Two thin rings round the brain, each with a light running along it. Called
 *  once for the far half, before the brain, and once for the near half. */
export function drawOrbits(c: CanvasRenderingContext2D, view: View, near: boolean) {
  const { time, built } = view;
  const orbits = [
    { at: leaning(1.36, 0.32, 1), rgb: CYAN, pace: 0.09, turn: time * 0.02 },
    { at: leaning(1.46, 0.5, -1), rgb: VIOLET, pace: -0.07, turn: -time * 0.015 },
  ];
  for (const { at, rgb, pace, turn } of orbits) {
    strokeRing(c, view, { at, parts: dashes(4, 0.86, turn), rgb, alpha: 0.32 * built, width: 1 }, near);
    strokeRing(c, view, { at, parts: dashes(90, 0.12, turn), rgb, alpha: 0.5 * built, width: 2.5 }, near);
    const head = time * pace;
    const tail = Math.sign(pace) * -0.09;
    strokeRing(c, view, { at, parts: [[head + Math.min(0, tail), Math.abs(tail)]], rgb: "225,245,255", alpha: 0.75 * built, width: 1.6 }, near);
  }
}

const SCAN_EVERY = 9;
const SCAN_S = 3.2;
/** Where the scan is now, from the bottom up, or null between two scans. */
export function scanHeight(time: number): number | null {
  const t = (time % SCAN_EVERY) / SCAN_S;
  return t < 1 ? -0.8 + t * 1.9 : null;
}

export function drawScan(c: CanvasRenderingContext2D, view: View, y: number) {
  const edge = Math.sin(Math.PI * Math.min(1, Math.max(0, (y + 0.8) / 1.9)));
  strokeRing(c, view, { at: flatRing(0.55 + edge * 0.62, y), parts: [[0, 1]], rgb: CYAN, alpha: 0.75 * edge, width: 1.2 }, null);
  strokeRing(c, view, { at: flatRing(0.6 + edge * 0.66, y), parts: dashes(60, 0.3, view.time * 0.05), rgb: CYAN, alpha: 0.4 * edge, width: 2 }, null);
}

const SHRINK = 5;
let small: HTMLCanvasElement | null = null;
/** Let bright parts spill light: the picture is shrunk and laid back over
 *  itself, which blurs it for almost nothing. */
export function bloom(c: CanvasRenderingContext2D, view: View) {
  small ??= document.createElement("canvas");
  const [w, h] = [Math.max(1, Math.round(view.width / SHRINK)), Math.max(1, Math.round(view.height / SHRINK))];
  if (small.width !== w || small.height !== h) [small.width, small.height] = [w, h];
  const s = small.getContext("2d");
  if (!s) return;
  s.globalCompositeOperation = "copy";
  s.imageSmoothingQuality = "high";
  s.drawImage(c.canvas, 0, 0, w, h);
  c.save();
  c.imageSmoothingQuality = "high";
  c.globalCompositeOperation = "lighter";
  c.globalAlpha = 0.42;
  c.drawImage(small, 0, 0, view.width, view.height);
  c.globalAlpha = 0.13;
  c.drawImage(small, -view.width * 0.015, -view.height * 0.015, view.width * 1.03, view.height * 1.03);
  c.restore();
}
