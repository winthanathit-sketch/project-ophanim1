import { project, type Projected, type SpecialistShape } from "@/lib/note/specialist3d";
import type { SpotState } from "./state";

export interface Spot {
  label: string;
  state: SpotState;
  active: boolean;
  /** How much it has been trained, 0 to 1. */
  strength: number;
}
export interface View {
  yaw: number;
  pitch: number;
  width: number;
  height: number;
  /** Seconds, for the sparks. Fixed when motion is off. */
  time: number;
}

type Tone = SpotState | "active" | "body" | "gear";
const RGB: Record<Tone, string> = {
  caught: "52,231,160",
  missed: "255,86,102",
  idle: "110,140,200",
  active: "96,180,255",
  body: "74,132,255",
  gear: "130,235,255",
};
const TONES = Object.keys(RGB) as Tone[];
const DEPTHS = 4;
const FONT = '500 13px "Noto Sans Thai", "Sarabun", Inter, system-ui, sans-serif';

const toneOf = (spot: Spot): Tone => (spot.active ? "active" : spot.state);

/** Lines and dots are drawn in batches of one colour and depth, which keeps a
 *  few thousand of them smooth. */
function batches<Item>(items: Item[], key: (item: Item) => { tone: Tone; depth: number }) {
  const groups = new Map<string, { tone: Tone; level: number; items: Item[] }>();
  for (const item of items) {
    const { tone, depth } = key(item);
    const level = Math.min(DEPTHS - 1, Math.floor(depth * DEPTHS));
    const id = `${level}:${TONES.indexOf(tone)}`;
    const group = groups.get(id) ?? { tone, level, items: [] };
    group.items.push(item);
    groups.set(id, group);
  }
  return [...groups.values()].sort((a, b) => a.level - b.level);
}

function drawThreads(c: CanvasRenderingContext2D, shape: SpecialistShape, at: Projected[], tones: Tone[]) {
  const groups = batches(shape.threads, ([a]) => ({ tone: tones[a], depth: at[a].depth }));
  for (const { tone, level, items } of groups) {
    const near = (level + 1) / DEPTHS;
    c.strokeStyle = `rgba(${RGB[tone]},${(tone === "gear" ? 0.95 : 0.4) * near * near})`;
    c.lineWidth = 0.5 + near * 0.6;
    c.beginPath();
    for (const [a, b] of items) {
      c.moveTo(at[a].x, at[a].y);
      c.lineTo(at[b].x, at[b].y);
    }
    c.stroke();
  }
}

function drawDots(c: CanvasRenderingContext2D, at: Projected[], tones: Tone[]) {
  const groups = batches(at.map((p, i) => ({ p, i })), ({ p, i }) => ({ tone: tones[i], depth: p.depth }));
  for (const { tone, level, items } of groups) {
    const near = (level + 1) / DEPTHS;
    const size = 0.8 + near * 1.3;
    c.fillStyle = `rgba(${RGB[tone]},${(tone === "gear" ? 1 : 0.75) * near * near})`;
    for (const { p } of items) c.fillRect(p.x - size / 2, p.y - size / 2, size, size);
  }
}

function glow(c: CanvasRenderingContext2D, x: number, y: number, radius: number, rgb: string, alpha: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(0.35, `rgba(${rgb},${alpha * 0.35})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g;
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

/** A thread from each spot to the head: bright for what the AI is good at. */
function drawBeams(c: CanvasRenderingContext2D, head: Projected, at: Projected[], spots: Spot[]) {
  for (const [i, spot] of spots.entries()) {
    const strong = spot.active || spot.state !== "idle";
    c.strokeStyle = `rgba(${RGB[toneOf(spot)]},${(strong ? 0.4 : 0.1) * (0.35 + at[i].depth * 0.65)})`;
    c.lineWidth = spot.active ? 2.5 : 1;
    c.beginPath();
    c.moveTo(at[i].x, at[i].y);
    c.quadraticCurveTo((at[i].x + head.x) / 2, Math.min(at[i].y, head.y) - 24, head.x, head.y);
    c.stroke();
  }
}

/** Sparks fly from what the AI is good at into its head. */
function drawSparks(c: CanvasRenderingContext2D, view: View, shape: SpecialistShape, spots: Spot[]) {
  for (const [i, spot] of spots.entries()) {
    if (!spot.active && spot.state !== "caught") continue;
    const speed = spot.active ? 1.6 : 0.35;
    for (let k = 0; k < 3; k++) {
      const t = (view.time * speed + k / 3 + i * 0.37) % 1;
      const s = shape.spots[i];
      const left = 1 - t;
      const { head } = shape;
      const p = project({ x: head.x + (s.x - head.x) * left, y: head.y + (s.y - head.y) * left, z: head.z + (s.z - head.z) * left }, view.yaw, view.pitch, view.width, view.height);
      glow(c, p.x, p.y, 7 * p.scale, RGB[toneOf(spot)], 0.75 * Math.sin(t * Math.PI));
    }
  }
}

function drawSpots(c: CanvasRenderingContext2D, view: View, at: Projected[], spots: Spot[]) {
  for (const [i, spot] of spots.entries()) {
    const { x, y, depth, scale } = at[i];
    const beat = spot.active ? 1 + 0.35 * Math.sin(view.time * 12) : 1;
    const radius = (spot.state === "idle" && !spot.active ? 13 : 26 + spot.strength * 16) * scale * beat;
    const rgb = RGB[toneOf(spot)];
    glow(c, x, y, radius, rgb, 0.25 + depth * 0.65);
    c.fillStyle = `rgba(255,255,255,${0.15 + depth * 0.8})`;
    c.beginPath();
    c.arc(x, y, (1.6 + spot.strength * 1.6) * scale, 0, Math.PI * 2);
    c.fill();
  }
}

/** Names for the spots facing the viewer, nearest first, none overlapping. */
function drawLabels(c: CanvasRenderingContext2D, view: View, at: Projected[], spots: Spot[]) {
  c.font = FONT;
  c.textBaseline = "middle";
  const taken: { x: number; y: number; w: number }[] = [];
  const order = spots
    .map((spot, i) => ({ spot, p: at[i] }))
    .filter(({ spot, p }) => spot.active || p.depth > 0.3)
    .sort((a, b) => Number(b.spot.active) - Number(a.spot.active) || b.p.depth - a.p.depth);
  for (const { spot, p } of order) {
    const w = c.measureText(spot.label).width + 16;
    const right = p.x >= view.width / 2;
    const x = Math.min(view.width - w - 6, Math.max(6, right ? p.x + 12 : p.x - 12 - w));
    if (taken.some((b) => Math.abs(b.y - p.y) < 25 && x < b.x + b.w + 4 && b.x < x + w + 4)) continue;
    taken.push({ x, y: p.y, w });
    c.fillStyle = "rgba(6,10,22,0.72)";
    c.beginPath();
    c.roundRect(x, p.y - 11, w, 22, 11);
    c.fill();
    c.strokeStyle = `rgba(${RGB[toneOf(spot)]},0.6)`;
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = "rgba(240,245,255,0.95)";
    c.fillText(spot.label, x + 8, p.y + 0.5);
  }
}

/** Draw one frame. */
export function paint(c: CanvasRenderingContext2D, view: View, shape: SpecialistShape, spots: Spot[]) {
  const { width, height, yaw, pitch } = view;
  const flat = (p: { x: number; y: number; z: number }) => project(p, yaw, pitch, width, height);
  const at = shape.points.map(flat);
  const tones = shape.points.map((p): Tone => (p.bright ? "gear" : "body"));
  const spotsAt = shape.spots.map(flat);
  c.globalCompositeOperation = "source-over";
  c.fillStyle = "#060a16";
  c.fillRect(0, 0, width, height);
  glow(c, width / 2, height * 0.45, Math.min(width, height) * 0.7, "46,84,190", 0.34);
  c.globalCompositeOperation = "lighter";
  drawBeams(c, flat(shape.head), spotsAt, spots);
  drawThreads(c, shape, at, tones);
  drawDots(c, at, tones);
  drawSparks(c, view, shape, spots);
  drawSpots(c, view, spotsAt, spots);
  c.globalCompositeOperation = "source-over";
  drawLabels(c, view, spotsAt, spots);
}
