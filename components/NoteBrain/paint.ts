import { project, type BrainMesh, type Point3, type Port, type Projected } from "@/lib/note/brain3d";
import type { SpotState } from "./state";

export interface Spot {
  label: string;
  state: SpotState;
  /** In the exam question being asked. */
  active: boolean;
  /** Being learned right now, which is when its lines run. */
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
}
interface Dot {
  x: number;
  y: number;
}
/** One line between a spot and the brain, in the direction the light runs. */
interface Line {
  from: Dot;
  bend: Dot;
  to: Dot;
  way: "in" | "out";
  /** Meets the far side of the brain, so the brain covers its end. */
  behind: boolean;
  offset: number;
}

type Tone = SpotState | "active" | "learning";
const RGB: Record<Tone, string> = {
  caught: "52,231,160",
  missed: "255,86,102",
  idle: "84,132,255",
  active: "120,200,255",
  learning: "150,225,255",
};
const WAY = { in: "70,205,255", out: "255,190,70" };
const FONT = '500 13px "Noto Sans Thai", "Sarabun", Inter, system-ui, sans-serif';
/** Below this there is room for only a few names. */
const NARROW = 700;
const NARROW_NAMES = 5;
/** A spot faces the viewer when it is at least this far forward. */
const FACING = 0.12;
const TAIL = 0.2;
const TAIL_STEPS = 9;

/** How brightly the net glows in each part. */
const POWER: Record<Tone, number> = { caught: 0.8, missed: 0.8, idle: 0.55, active: 1.4, learning: 2 };

/** Strands in each bundle of lines, and lights on each strand. */
const STRANDS = 6;
const LIGHTS = 2;

function toneOf(spot: Spot): Tone {
  if (spot.learning) return "learning";
  return spot.active ? "active" : spot.state;
}

/** Colour and brightness of every spot's part of the brain, then of the rest. */
export function coloursOf(spots: Spot[]): Float32Array {
  const rows = spots.map(toneOf).map((tone) => [...RGB[tone].split(",").map((v) => Number(v) / 255), POWER[tone]]);
  rows.push([0.28, 0.36, 0.75, 0.22]);
  return new Float32Array(rows.flat());
}

function glow(c: CanvasRenderingContext2D, x: number, y: number, radius: number, rgb: string, alpha: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(0.35, `rgba(${rgb},${alpha * 0.35})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g;
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

/** A bundle of lines in and one out, for the spots being learned. */
function linesOf(ports: Port[], at: Projected[], spots: Spot[], view: View): Line[] {
  const bundle = (i: number, way: Line["way"]) => {
    const { side, row } = ports[i];
    const spot = at[i];
    const edge = view.width / 2 + side * (view.width / 2 + 10);
    return Array.from({ length: STRANDS }, (_, k): Line => {
      const spread = 12 + k * 20;
      const y = view.height * (0.25 + row * 0.5) + (way === "in" ? -spread : spread);
      const far = { x: edge, y };
      const bend = { x: (edge + spot.x) / 2 + side * view.width * 0.04, y };
      const [from, to] = way === "in" ? [far, spot] : [spot, far];
      return { from, bend, to, way, behind: spot.z < FACING, offset: (k * 0.37 + (way === "in" ? 0 : 0.5)) % 1 };
    });
  };
  return spots.flatMap((spot, i) => (spot.learning ? [...bundle(i, "in"), ...bundle(i, "out")] : []));
}

function along({ from, bend, to }: Line, t: number): Dot {
  const k = 1 - t;
  return {
    x: k * k * from.x + 2 * k * t * bend.x + t * t * to.x,
    y: k * k * from.y + 2 * k * t * bend.y + t * t * to.y,
  };
}

/** One light with a tail, `head` of the way along. */
function drawLight(c: CanvasRenderingContext2D, line: Line, head: number) {
  const rgb = WAY[line.way];
  for (let k = 0; k < TAIL_STEPS; k++) {
    const a = head - (TAIL * (k + 1)) / TAIL_STEPS;
    const b = head - (TAIL * k) / TAIL_STEPS;
    if (b <= 0 || a >= 1) continue;
    const [p, q] = [along(line, Math.max(0, a)), along(line, Math.min(1, b))];
    const bright = 1 - k / TAIL_STEPS;
    c.strokeStyle = `rgba(${rgb},${bright * bright})`;
    c.lineWidth = 0.8 + bright * 1.8;
    c.beginPath();
    c.moveTo(p.x, p.y);
    c.lineTo(q.x, q.y);
    c.stroke();
  }
  if (head >= 1) return;
  const p = along(line, head);
  glow(c, p.x, p.y, 10, rgb, 0.9);
}

/** The line itself, faint, and the lights running along it. */
function drawLine(c: CanvasRenderingContext2D, line: Line, time: number) {
  c.strokeStyle = `rgba(${WAY[line.way]},0.28)`;
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(line.from.x, line.from.y);
  c.quadraticCurveTo(line.bend.x, line.bend.y, line.to.x, line.to.y);
  c.stroke();
  for (let k = 0; k < LIGHTS; k++) drawLight(c, line, ((time * 0.55 + line.offset + k / LIGHTS) % 1) * (1 + TAIL));
}

function drawSpots(c: CanvasRenderingContext2D, view: View, at: Projected[], spots: Spot[], near: boolean) {
  for (const [i, spot] of spots.entries()) {
    const { x, y, z, scale } = at[i];
    if (z >= FACING !== near) continue;
    const beat = spot.active || spot.learning ? 1.3 + 0.35 * Math.sin(view.time * 12) : 1;
    const radius = (spot.state === "idle" && !spot.active && !spot.learning ? 16 : 26 + spot.strength * 16) * scale * beat;
    glow(c, x, y, radius, RGB[toneOf(spot)], 0.9);
    c.fillStyle = "rgba(255,255,255,0.95)";
    c.beginPath();
    c.arc(x, y, (2 + spot.strength * 1.8) * scale, 0, Math.PI * 2);
    c.fill();
  }
}

/** Names beside the spots facing the viewer, nearest first, none overlapping. */
function drawLabels(c: CanvasRenderingContext2D, view: View, at: Projected[], spots: Spot[]) {
  c.font = FONT;
  c.textBaseline = "middle";
  const taken: { x: number; y: number; w: number }[] = [];
  const order = spots
    .map((spot, i) => ({ spot, p: at[i] }))
    .filter(({ spot, p }) => spot.active || spot.learning || p.z >= FACING)
    .sort((a, b) => Number(b.spot.active || b.spot.learning) - Number(a.spot.active || a.spot.learning) || b.p.z - a.p.z);
  const most = view.width < NARROW ? NARROW_NAMES : order.length;
  for (const { spot, p } of order) {
    if (taken.length >= most) break;
    const w = c.measureText(spot.label).width + 16;
    const right = p.x >= view.width / 2;
    const x = Math.min(view.width - w - 6, Math.max(6, right ? p.x + 12 : p.x - 12 - w));
    if (taken.some((b) => Math.abs(b.y - p.y) < 27 && x < b.x + b.w + 6 && b.x < x + w + 6)) continue;
    taken.push({ x, y: p.y, w });
    c.fillStyle = "rgba(6,10,22,0.82)";
    c.beginPath();
    c.roundRect(x, p.y - 11, w, 22, 11);
    c.fill();
    c.strokeStyle = `rgba(${RGB[toneOf(spot)]},0.75)`;
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = "rgba(240,245,255,0.97)";
    c.fillText(spot.label, x + 8, p.y + 0.5);
  }
}

/** The brain as dots, for a browser without WebGL. */
function drawDots(c: CanvasRenderingContext2D, view: View, mesh: BrainMesh, spots: Spot[]) {
  const step = Math.max(1, Math.floor(mesh.heights.length / 4000));
  for (let i = 0; i < mesh.heights.length; i += step) {
    const [x, y, z] = mesh.positions.subarray(i * 3, i * 3 + 3);
    const p = project({ x, y, z }, view.yaw, view.pitch, view.width, view.height);
    const spot = spots[mesh.owners[i]];
    c.fillStyle = `rgba(${RGB[spot ? toneOf(spot) : "idle"]},${(0.15 + 0.6 * mesh.heights[i]) * (p.z > 0 ? 1 : 0.35)})`;
    c.fillRect(p.x, p.y, 1.8, 1.8);
  }
}

export interface Scene {
  mesh: BrainMesh;
  places: Point3[];
  ports: Port[];
  spots: Spot[];
  /** The brain already drawn for this view, or null to draw it as dots. */
  brain: HTMLCanvasElement | null;
}

/** Draw one frame: what is behind the brain, the brain, then what is in front. */
export function paint(c: CanvasRenderingContext2D, view: View, { mesh, places, ports, spots, brain }: Scene) {
  const { width, height } = view;
  const at = places.map((p) => project(p, view.yaw, view.pitch, width, height));
  const lines = linesOf(ports, at, spots, view);
  c.globalCompositeOperation = "source-over";
  c.fillStyle = "#060a16";
  c.fillRect(0, 0, width, height);
  glow(c, width / 2, height * 0.45, Math.min(width, height) * 0.85, "46,84,190", 0.42);
  c.globalCompositeOperation = "lighter";
  for (const line of lines) if (line.behind) drawLine(c, line, view.time);
  drawSpots(c, view, at, spots, false);
  c.globalCompositeOperation = "source-over";
  if (brain) c.drawImage(brain, 0, 0, width, height);
  else drawDots(c, view, mesh, spots);
  c.globalCompositeOperation = "lighter";
  for (const line of lines) if (!line.behind) drawLine(c, line, view.time);
  drawSpots(c, view, at, spots, true);
  c.globalCompositeOperation = "source-over";
  drawLabels(c, view, at, spots);
}
