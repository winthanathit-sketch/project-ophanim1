import { arrived, onItsWay, project, type BrainShape, type Point3, type Projected } from "@/lib/note/brain3d";
import type { SpotState } from "./state";

export interface Spot {
  label: string;
  state: SpotState;
  /** In the exam question being asked. */
  active: boolean;
  /** Being learned right now. */
  learning: boolean;
  /** How much it has been trained, 0 to 1. */
  strength: number;
}
export interface View {
  yaw: number;
  pitch: number;
  width: number;
  height: number;
  /** Seconds, for the moving light. Fixed when motion is off. */
  time: number;
  /** How far the brain has been put together, 0 to 1. */
  built: number;
}
interface Dot {
  x: number;
  y: number;
}

type Tone = SpotState | "busy";
const RGB: Record<Tone, string> = {
  caught: "52,231,160",
  missed: "255,86,102",
  idle: "96,136,226",
  busy: "150,225,255",
};
/** Lighter, for a signal running through that part. */
const SIGNAL: Record<Tone, string> = {
  caught: "190,255,226",
  missed: "255,196,200",
  idle: "150,200,255",
  busy: "255,255,255",
};
/** The folds, a shade brighter than the threads under them. */
const FOLD: Record<Tone, string> = {
  caught: "96,255,196",
  missed: "255,122,134",
  idle: "126,170,255",
  busy: "190,240,255",
};
const WAY = { in: "70,205,255", out: "255,190,70" };
const TONES = Object.keys(RGB) as Tone[];
const DEPTHS = 4;
/** Steps of extra light, from a passing wave. */
const LIGHTS = 4;
const FONT = '500 13px "Noto Sans Thai", "Sarabun", Inter, system-ui, sans-serif';

const isBusy = (spot: Spot) => spot.active || spot.learning;
function toneOf(spot: Spot | undefined): Tone {
  if (!spot) return "idle";
  return isBusy(spot) ? "busy" : spot.state;
}
const distance = (a: Point3, b: Point3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Every point ready to draw: where it is, its colour, and its extra light. */
interface Net {
  at: Projected[];
  tones: Tone[];
  light: number[];
  /** How far each point has come to its place, 0 to 1. */
  here: number[];
}

/** A soft wave crosses the whole brain every few seconds, and rings spread from
 *  each part that is learning or answering. */
function lightAt(p: Point3, time: number, centres: Point3[]): number {
  const front = ((time * 0.42) % 1.9) * 2 - 1.7;
  let light = 0.75 * Math.exp(-(((p.z + p.y * 0.35 + 0.09 * Math.sin(p.x * 7 + time) - front) / 0.16) ** 2));
  for (const centre of centres) {
    const d = distance(p, centre);
    const ring = (time * 1.1) % 1.2;
    light += (1.2 - ring) * Math.exp(-(((d - ring) / 0.09) ** 2)) + 0.6 * Math.exp(-((d / 0.3) ** 2));
  }
  return Math.min(1, light);
}

/** Lines and dots are drawn in batches of one colour, depth and light, which
 *  keeps a few thousand of them smooth. */
function batches<Item>(items: Item[], net: Net, point: (item: Item) => number) {
  const groups = new Map<string, { tone: Tone; near: number; light: number; items: Item[] }>();
  for (const item of items) {
    const i = point(item);
    const tone = net.tones[i];
    const level = Math.min(DEPTHS - 1, Math.floor(net.at[i].depth * DEPTHS));
    const light = Math.round(net.light[i] * (LIGHTS - 1));
    const id = `${level}:${light}:${TONES.indexOf(tone)}`;
    const group = groups.get(id) ?? { tone, near: (level + 1) / DEPTHS, light: light / (LIGHTS - 1), items: [] };
    group.items.push(item);
    groups.set(id, group);
  }
  return [...groups.values()].sort((a, b) => a.near - b.near);
}

/** A thread is tied once both its ends are nearly in place. */
const TIED = 0.93;

function drawThreads(c: CanvasRenderingContext2D, shape: BrainShape, net: Net) {
  const { at, here } = net;
  const tied = shape.threads.filter(([a, b]) => here[a] > TIED && here[b] > TIED);
  for (const { tone, near, light, items } of batches(tied, net, ([a]) => a)) {
    const base = tone === "idle" ? 0.13 : 0.24;
    c.strokeStyle = `rgba(${RGB[tone]},${Math.min(1, (base + light * 0.45) * near * near)})`;
    c.lineWidth = 0.5 + near * 0.5 + light * 0.4;
    c.beginPath();
    for (const [a, b] of items) {
      c.moveTo(at[a].x, at[a].y);
      c.lineTo(at[b].x, at[b].y);
    }
    c.stroke();
  }
}

const FOLD_NEAR = 6;
/** The lines along the folds, on the side facing the viewer. While the brain is
 *  put together they are drawn from the bottom up, white where the pen is. */
function drawFolds(c: CanvasRenderingContext2D, view: View, shape: BrainShape, spots: Spot[], flat: (p: Point3) => Projected, centres: Point3[]) {
  const groups = new Map<string, { style: string; width: number; ends: [Dot, Dot][] }>();
  for (const line of shape.folds) {
    const pen = (view.built - 0.3) / 0.7 - line.born * 0.86;
    if (pen <= 0) continue;
    const a = flat(line.a);
    const near = Math.round(Math.min(1, Math.max(0, (a.depth - 0.42) * 2.4)) * FOLD_NEAR);
    if (near === 0) continue;
    const wet = view.built < 1 ? Math.max(0, 1 - pen / 0.12) : 0;
    const light = Math.round(Math.min(1, lightAt(line.a, view.time, centres) + wet) * (LIGHTS - 1)) / (LIGHTS - 1);
    const tone = toneOf(spots[line.owner]);
    const id = `${near}:${light}:${tone}`;
    const share = near / FOLD_NEAR;
    const group = groups.get(id) ?? {
      style: `rgba(${light > 0.6 ? SIGNAL[tone] : FOLD[tone]},${share * (0.6 + light * 0.4)})`,
      width: 0.7 + share * 0.9 + light * 0.8,
      ends: [],
    };
    group.ends.push([a, flat(line.b)]);
    groups.set(id, group);
  }
  c.lineCap = "round";
  for (const { style, width, ends } of groups.values()) {
    c.strokeStyle = style;
    c.lineWidth = width;
    c.beginPath();
    for (const [a, b] of ends) {
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
    }
    c.stroke();
  }
}

function drawDots(c: CanvasRenderingContext2D, net: Net) {
  const out = net.at.map((_, i) => i).filter((i) => net.here[i] > 0);
  for (const { tone, near, light, items } of batches(out, net, (i) => i)) {
    const size = 0.9 + near * 1.4 + light * 1.4;
    c.fillStyle = `rgba(${light > 0.5 ? SIGNAL[tone] : RGB[tone]},${Math.min(1, ((tone === "idle" ? 0.6 : 0.95) + light) * near * near)})`;
    for (const i of items) c.fillRect(net.at[i].x - size / 2, net.at[i].y - size / 2, size, size);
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

/** A light with a fading tail along any path given by `where(0 to 1)`. */
function drawComet(c: CanvasRenderingContext2D, where: (t: number) => Dot, head: number, look: { tail: number; rgb: string; width: number; alpha: number }) {
  const steps = 10;
  for (let k = 0; k < steps; k++) {
    const b = head - (look.tail * k) / steps;
    const a = b - look.tail / steps;
    if (b <= 0 || a >= 1) continue;
    const [p, q] = [where(Math.max(0, a)), where(Math.min(1, b))];
    const bright = 1 - k / steps;
    c.strokeStyle = `rgba(${look.rgb},${bright * bright * look.alpha})`;
    c.lineWidth = look.width * (0.35 + bright * 0.65);
    c.beginPath();
    c.moveTo(p.x, p.y);
    c.lineTo(q.x, q.y);
    c.stroke();
  }
  if (head <= 0 || head >= 1) return;
  const p = where(head);
  glow(c, p.x, p.y, look.width * 4.5, look.rgb, 0.85 * look.alpha);
}

/** Signals hopping along the threads, like a brain thinking. */
function drawSignals(c: CanvasRenderingContext2D, view: View, shape: BrainShape, net: Net) {
  for (const [i, route] of shape.routes.entries()) {
    const pace = 0.16 + (i % 7) * 0.022;
    const head = ((view.time * pace + i * 0.618) % 1) * 1.45;
    const last = route.length - 1;
    const where = (t: number): Dot => {
      const k = Math.min(last - 1, Math.floor(t * last));
      const [a, b] = [net.at[route[k]], net.at[route[k + 1]]];
      const f = t * last - k;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    };
    const here = route[Math.min(last, Math.floor(Math.min(1, head) * last))];
    const { depth } = net.at[here];
    drawComet(c, where, head, { tail: 0.35, rgb: SIGNAL[net.tones[here]], width: 1 + depth * 1.5, alpha: 0.12 + depth * depth * 0.88 });
  }
}

const STRANDS = 13;
/** Strands stream in from the left edge to a busy spot, and out to the right. */
function drawStream(c: CanvasRenderingContext2D, view: View, spot: Dot, way: "in" | "out") {
  const edge = way === "in" ? -12 : view.width + 12;
  const rgb = WAY[way];
  for (let k = 0; k < STRANDS; k++) {
    const share = k / (STRANDS - 1) - 0.5;
    const far = { x: edge, y: view.height * (0.5 + share * 0.86) + 7 * Math.sin(view.time * 0.9 + k * 1.7) };
    const reach = (spot.x - edge) * 0.55;
    const [p1, p2] = [{ x: edge + reach, y: far.y }, { x: spot.x - reach * 0.75, y: spot.y + share * 46 }];
    const fromEdge = (t: number): Dot => {
      const u = 1 - t;
      const mix = (a: number, b: number, d: number, e: number) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * d + t * t * t * e;
      return { x: mix(far.x, p1.x, p2.x, spot.x), y: mix(far.y, p1.y, p2.y, spot.y) };
    };
    const where = way === "in" ? fromEdge : (t: number) => fromEdge(1 - t);
    const fade = c.createLinearGradient(edge, 0, spot.x, 0);
    fade.addColorStop(0, `rgba(${rgb},0.04)`);
    fade.addColorStop(1, `rgba(${rgb},0.42)`);
    c.strokeStyle = fade;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(far.x, far.y);
    c.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, spot.x, spot.y);
    c.stroke();
    for (const lag of [0, 0.5]) {
      const head = ((view.time * (0.5 + (k % 4) * 0.05) + k * 0.381 + lag) % 1) * 1.25;
      drawComet(c, where, head, { tail: 0.22, rgb, width: 2.4, alpha: 1 });
    }
  }
}

function drawSpots(c: CanvasRenderingContext2D, view: View, at: Projected[], spots: Spot[]) {
  for (const [i, spot] of spots.entries()) {
    const { x, y, depth, scale } = at[i];
    const beat = isBusy(spot) ? 1.35 + 0.3 * Math.sin(view.time * 9) : 1 + 0.1 * Math.sin(view.time * 1.8 + i);
    const radius = (toneOf(spot) === "idle" ? 15 : 26 + spot.strength * 16) * scale * beat;
    glow(c, x, y, radius, RGB[toneOf(spot)], 0.25 + depth * 0.65);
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
    .filter(({ spot, p }) => isBusy(spot) || p.depth > 0.55)
    .sort((a, b) => Number(isBusy(b.spot)) - Number(isBusy(a.spot)) || b.p.depth - a.p.depth);
  for (const { spot, p } of order) {
    const w = c.measureText(spot.label).width + 16;
    const right = p.x >= view.width / 2;
    const x = Math.min(view.width - w - 6, Math.max(6, right ? p.x + 12 : p.x - 12 - w));
    if (taken.some((b) => Math.abs(b.y - p.y) < 27 && x < b.x + b.w + 6 && b.x < x + w + 6)) continue;
    taken.push({ x, y: p.y, w });
    c.fillStyle = "rgba(6,10,22,0.76)";
    c.beginPath();
    c.roundRect(x, p.y - 11, w, 22, 11);
    c.fill();
    c.strokeStyle = `rgba(${RGB[toneOf(spot)]},0.7)`;
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = "rgba(240,245,255,0.96)";
    c.fillText(spot.label, x + 8, p.y + 0.5);
  }
}

/** Draw one frame. */
export function paint(c: CanvasRenderingContext2D, view: View, shape: BrainShape, spots: Spot[]) {
  const { width, height, yaw, pitch, time, built } = view;
  const flat = (p: Point3) => project(p, yaw, pitch, width, height);
  const centres = shape.spots.filter((_, i) => isBusy(spots[i]));
  const here = shape.points.map((p) => arrived(p.born, built));
  const net: Net = {
    at: shape.points.map((p, i) => flat(onItsWay(p, here[i]))),
    tones: shape.points.map((p) => toneOf(spots[p.owner])),
    // Pieces shine while they fly, and the tops of the folds a little after.
    light: shape.points.map((p, i) => Math.min(1, lightAt(p, time, centres) + p.ridge * 0.18 + (1 - here[i]) * 0.7)),
    here,
  };
  const whole = Math.max(0, (built - 0.85) / 0.15);
  const spotsAt = shape.spots.map(flat);
  c.globalCompositeOperation = "source-over";
  c.fillStyle = "#060a16";
  c.fillRect(0, 0, width, height);
  glow(c, width / 2, height * 0.47, Math.min(width, height) * 0.75, "46,84,190", 0.34 * built + 0.5 * Math.sin(Math.PI * whole));
  c.globalCompositeOperation = "lighter";
  drawThreads(c, shape, net);
  drawFolds(c, view, shape, spots, flat, centres);
  drawDots(c, net);
  // It thinks and shows names only once it is whole.
  if (whole === 0) return;
  c.globalAlpha = whole;
  drawSignals(c, view, shape, net);
  for (const [i, spot] of spots.entries()) {
    if (!isBusy(spot)) continue;
    drawStream(c, view, spotsAt[i], "in");
    drawStream(c, view, spotsAt[i], "out");
  }
  drawSpots(c, view, spotsAt, spots);
  c.globalCompositeOperation = "source-over";
  drawLabels(c, view, spotsAt, spots);
  c.globalAlpha = 1;
}
