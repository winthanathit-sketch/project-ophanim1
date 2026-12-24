import { project, type BrainMesh, type Port, type Projected } from "@/lib/note/brain3d";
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
  active: boolean;
  offset: number;
}

type Tone = SpotState | "active";
const RGB: Record<Tone, string> = {
  caught: "52,231,160",
  missed: "255,86,102",
  idle: "110,140,200",
  active: "255,255,255",
};
const WAY = { in: "70,205,255", out: "255,190,70" };
const FONT = '500 13px "Noto Sans Thai", "Sarabun", Inter, system-ui, sans-serif';
/** Below this the names would cover the brain, so only the one in play shows. */
const NARROW = 700;
const TAIL = 0.2;
const TAIL_STEPS = 9;

const toneOf = (spot: Spot): Tone => (spot.active ? "active" : spot.state);

function glow(c: CanvasRenderingContext2D, x: number, y: number, radius: number, rgb: string, alpha: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(0.35, `rgba(${rgb},${alpha * 0.35})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g;
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

/** Spots stay in two columns while the brain turns between them. */
function placeSpot(port: Port, view: View): Dot {
  const narrow = view.width < NARROW;
  const reach = narrow ? view.width * 0.4 : Math.min(view.width * 0.29, 330);
  const lane = Math.min(view.width * (narrow ? 0.03 : 0.045), 50);
  return { x: view.width / 2 + port.side * (reach + port.lane * lane), y: 24 + port.row * (view.height - 48) };
}

function linesOf(ports: Port[], at: Dot[], spots: Spot[], view: View): Line[] {
  return ports.flatMap((port, i) => {
    const flat = (p: Port["enter"]) => project(p, view.yaw, view.pitch, view.width, view.height);
    const line = (way: Line["way"], end: Projected): Line => {
      const spot = at[i];
      const bend = { x: spot.x + (end.x - spot.x) * 0.45, y: spot.y + (way === "in" ? -16 : 16) };
      const [from, to] = way === "in" ? [spot, end] : [end, spot];
      return { from, bend, to, way, behind: end.z < -0.05, active: spots[i].active, offset: (i * 0.37 + (way === "in" ? 0 : 0.5)) % 1 };
    };
    return [line("in", flat(port.enter)), line("out", flat(port.leave))];
  });
}

function along({ from, bend, to }: Line, t: number): Dot {
  const k = 1 - t;
  return {
    x: k * k * from.x + 2 * k * t * bend.x + t * t * to.x,
    y: k * k * from.y + 2 * k * t * bend.y + t * t * to.y,
  };
}

/** The line itself, faint, and a streak of light running along it. */
function drawLine(c: CanvasRenderingContext2D, line: Line, time: number) {
  const rgb = WAY[line.way];
  c.strokeStyle = `rgba(${rgb},${line.active ? 0.7 : 0.2})`;
  c.lineWidth = line.active ? 1.8 : 1;
  c.beginPath();
  c.moveTo(line.from.x, line.from.y);
  c.quadraticCurveTo(line.bend.x, line.bend.y, line.to.x, line.to.y);
  c.stroke();

  const head = ((time * (line.active ? 0.9 : 0.32) + line.offset) % 1) * (1 + TAIL);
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
  if (head < 1) {
    const p = along(line, head);
    glow(c, p.x, p.y, line.active ? 14 : 9, rgb, 0.9);
  }
}

/** A light where each line meets the brain. */
function drawTouch(c: CanvasRenderingContext2D, line: Line) {
  const end = line.way === "in" ? line.to : line.from;
  glow(c, end.x, end.y, line.active ? 16 : 8, WAY[line.way], line.active ? 0.9 : 0.6);
}

function drawSpots(c: CanvasRenderingContext2D, view: View, at: Dot[], spots: Spot[]) {
  for (const [i, spot] of spots.entries()) {
    const beat = spot.active ? 1 + 0.35 * Math.sin(view.time * 12) : 1;
    const radius = (spot.state === "idle" && !spot.active ? 11 : 16 + spot.strength * 12) * beat;
    glow(c, at[i].x, at[i].y, radius, RGB[toneOf(spot)], 0.85);
    c.fillStyle = "rgba(255,255,255,0.9)";
    c.beginPath();
    c.arc(at[i].x, at[i].y, 1.6 + spot.strength * 1.6, 0, Math.PI * 2);
    c.fill();
  }
}

/** Names beside the spots, the one in play first, none overlapping. */
function drawLabels(c: CanvasRenderingContext2D, view: View, at: Dot[], spots: Spot[]) {
  c.font = FONT;
  c.textBaseline = "middle";
  const taken: { x: number; y: number; w: number }[] = [];
  const order = spots
    .map((spot, i) => ({ spot, p: at[i] }))
    .filter(({ spot }) => spot.active || view.width >= NARROW)
    .sort((a, b) => Number(b.spot.active) - Number(a.spot.active));
  for (const { spot, p } of order) {
    const w = c.measureText(spot.label).width + 16;
    const right = p.x >= view.width / 2;
    const x = Math.min(view.width - w - 6, Math.max(6, right ? p.x + 12 : p.x - 12 - w));
    if (taken.some((b) => Math.abs(b.y - p.y) < 25 && x < b.x + b.w + 4 && b.x < x + w + 4)) continue;
    taken.push({ x, y: p.y, w });
    c.fillStyle = "rgba(6,10,22,0.78)";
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

/** The brain as dots, for a browser without WebGL. */
function drawDots(c: CanvasRenderingContext2D, view: View, mesh: BrainMesh) {
  const step = Math.max(1, Math.floor(mesh.heights.length / 4000));
  for (let i = 0; i < mesh.heights.length; i += step) {
    const [x, y, z] = mesh.positions.subarray(i * 3, i * 3 + 3);
    const p = project({ x, y, z }, view.yaw, view.pitch, view.width, view.height);
    c.fillStyle = `rgba(96,160,255,${(0.15 + 0.6 * mesh.heights[i]) * (p.z > 0 ? 1 : 0.35)})`;
    c.fillRect(p.x, p.y, 1.8, 1.8);
  }
}

export interface Scene {
  mesh: BrainMesh;
  ports: Port[];
  spots: Spot[];
  /** The brain already drawn for this view, or null to draw it as dots. */
  brain: HTMLCanvasElement | null;
}

/** Draw one frame: far lines, the brain, near lines, then the spots. */
export function paint(c: CanvasRenderingContext2D, view: View, { mesh, ports, spots, brain }: Scene) {
  const { width, height } = view;
  const at = ports.map((p) => placeSpot(p, view));
  const lines = linesOf(ports, at, spots, view);
  c.globalCompositeOperation = "source-over";
  c.fillStyle = "#060a16";
  c.fillRect(0, 0, width, height);
  glow(c, width / 2, height * 0.45, Math.min(width, height) * 0.75, "46,84,190", 0.4);
  c.globalCompositeOperation = "lighter";
  for (const line of lines) if (line.behind) drawLine(c, line, view.time);
  c.globalCompositeOperation = "source-over";
  if (brain) c.drawImage(brain, 0, 0, width, height);
  else drawDots(c, view, mesh);
  c.globalCompositeOperation = "lighter";
  for (const line of lines) {
    if (line.behind) continue;
    drawLine(c, line, view.time);
    drawTouch(c, line);
  }
  drawSpots(c, view, at, spots);
  c.globalCompositeOperation = "source-over";
  drawLabels(c, view, at, spots);
}
