/**
 * The AI's brain in 3D: two folded halves, a cerebellum and a stem, as one
 * mesh. Plain geometry with fixed noise, so it looks the same every time and
 * can be tested without a screen. y is up and z is the front.
 */
export interface Point3 {
  x: number;
  y: number;
  z: number;
}
export interface BrainMesh {
  /** x, y, z of each corner. */
  positions: Float32Array;
  normals: Float32Array;
  /** 1 on top of a fold, 0 at the bottom of a groove. */
  heights: Float32Array;
  triangles: Uint32Array;
}

type Surface = (p: Point3) => Point3 & { height: number };

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
const bump = (v: number, width: number) => Math.exp(-((v / width) ** 2));

function hash(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Smooth repeatable noise, -1 to 1. */
function noise(x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [u, v, w] = [smooth(x - i), smooth(y - j), smooth(z - k)];
  const row = (b: number, c: number) => mix(hash(i, j + b, k + c), hash(i + 1, j + b, k + c), u);
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w) * 2 - 1;
}

/** Winding folds: broad rounded ridges with narrow grooves between them. */
function folds(p: Point3, side: number): number {
  const s = side * 5.3;
  const a = noise(p.x * 2.3 + s, p.y * 2.3, p.z * 2.3);
  const b = noise(p.x * 4.6 + 9, p.y * 4.6 + s, p.z * 4.6);
  const wave = Math.sin(p.y * 7 + p.z * 11 + p.x * 4 + a * 6 + b * 3.4);
  // Rounded at the bottom, so a groove has no sharp edge to show the mesh.
  return Math.min(1, ((wave * wave + 0.02) / 1.02) ** 0.34 * 1.06);
}

/** One half: flat where it meets the other, with a temporal lobe set off by
 *  the long groove along its side. */
const half = (side: number): Surface => (p) => {
  const outer = Math.max(0, p.x);
  const groove = bump(p.y + 0.12 - p.z * -0.32, 0.085) * smooth(Math.min(1, outer * 1.6)) * (p.z > -0.55 ? 1 : bump(p.z + 0.55, 0.15));
  const height = folds(p, side) * (1 - groove);
  const k = 1 + 0.075 * (height - 0.75) - 0.09 * groove;
  const temporal = bump(p.y + 0.5, 0.32) * bump(p.z - 0.12, 0.55);
  const front = 1 - 0.2 * Math.max(0, p.z) ** 2;
  const wide = p.x > 0 ? p.x * (0.5 + 0.07 * temporal) * front : p.x * 0.03;
  return {
    x: side * (0.045 + wide * k),
    y: (p.y > 0 ? p.y * 0.6 : p.y * 0.4) * k + 0.1 - 0.05 * p.z * p.z,
    z: p.z * 0.82 * k,
    height,
  };
};

/** Fine level leaves, tucked under the back. */
const cerebellum: Surface = (p) => {
  const height = Math.abs(Math.sin(p.y * 17 + p.z * 2.5)) ** 0.6;
  const k = (1 + 0.05 * (height - 0.7)) * (1 - 0.12 * bump(p.x, 0.12));
  return { x: p.x * 0.38 * k, y: p.y * 0.19 * k - 0.35, z: p.z * 0.26 * k - 0.5, height };
};

const stem: Surface = (p) => {
  const down = (1 - p.y) / 2;
  const r = 0.125 - 0.045 * down + 0.03 * bump(p.y - 0.25, 0.3);
  return { x: p.x * r, y: -0.2 - down * 0.6, z: p.z * r - 0.18 - down * 0.14, height: 0.7 };
};

/** Even squares over a ball: six sides of a cube, blown up. */
function ball(n: number): { at: Point3[]; triangles: number[] } {
  const at: Point3[] = [];
  const triangles: number[] = [];
  for (let face = 0; face < 6; face++) {
    const start = at.length;
    const sign = face % 2 ? -1 : 1;
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n; j++) {
        const u = Math.tan(((i / n) * 2 - 1) * (Math.PI / 4)) * sign;
        const v = Math.tan(((j / n) * 2 - 1) * (Math.PI / 4));
        const r = Math.hypot(1, u, v);
        const [a, b, c] = [sign / r, u / r, v / r];
        at.push([{ x: a, y: b, z: c }, { x: c, y: a, z: b }, { x: b, y: c, z: a }][face >> 1]);
        if (i === n || j === n) continue;
        const q = start + i * (n + 1) + j;
        triangles.push(q, q + n + 1, q + 1, q + 1, q + n + 1, q + n + 2);
      }
    }
  }
  return { at, triangles };
}

const minus = (a: Point3, b: Point3): Point3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross = (a: Point3, b: Point3): Point3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
function unit(p: Point3): Point3 {
  const r = Math.hypot(p.x, p.y, p.z) || 1;
  return { x: p.x / r, y: p.y / r, z: p.z / r };
}

const STEP = 0.012;
/** Which way the surface faces, from two points close by. */
function facing(surface: Surface, p: Point3, here: Point3, mirrored: boolean): Point3 {
  const t = unit(cross(p, Math.abs(p.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 }));
  const s = cross(p, t);
  const near = (d: Point3) => surface(unit({ x: p.x + d.x * STEP, y: p.y + d.y * STEP, z: p.z + d.z * STEP }));
  const n = unit(cross(minus(near(t), here), minus(near(s), here)));
  return mirrored ? { x: -n.x, y: -n.y, z: -n.z } : n;
}

/** Build the whole brain. `detail` is the squares along each cube side. */
export function buildBrain(detail = 112): BrainMesh {
  const parts = [
    { surface: half(1), n: detail, mirrored: false },
    { surface: half(-1), n: detail, mirrored: true },
    { surface: cerebellum, n: Math.round(detail * 0.6), mirrored: false },
    { surface: stem, n: Math.round(detail * 0.2), mirrored: false },
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const heights: number[] = [];
  const triangles: number[] = [];
  for (const { surface, n, mirrored } of parts) {
    const start = heights.length;
    const net = ball(n);
    for (const p of net.at) {
      const here = surface(p);
      const out = facing(surface, p, here, mirrored);
      positions.push(here.x, here.y, here.z);
      normals.push(out.x, out.y, out.z);
      heights.push(here.height);
    }
    for (const i of net.triangles) triangles.push(start + i);
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    heights: new Float32Array(heights),
    triangles: new Uint32Array(triangles),
  };
}

export interface Port {
  /** -1 for the left column, 1 for the right. */
  side: number;
  /** Down the column, 0 to 1. */
  row: number;
  /** Which of the three lanes it sits in. */
  lane: number;
  /** Where its lines enter and leave the brain. */
  enter: Point3;
  leave: Point3;
}

/** A place beside the brain for each scenario, and where its lines meet it. */
export function placePorts(count: number): Port[] {
  const rows = Math.ceil(count / 2);
  return Array.from({ length: count }, (_, i) => {
    const side = i < rows ? -1 : 1;
    const row = (i % rows) / Math.max(1, rows - 1);
    const touch = (z: number) => {
      const y = 0.8 - row * 1.4;
      const x = Math.sqrt(Math.max(0.05, 1 - y * y - z * z));
      const p = half(side)(unit({ x, y, z }));
      return { x: p.x, y: p.y, z: p.z };
    };
    const along = 0.5 * Math.sin(i * 2.4);
    return { side, row, lane: i % 3, enter: touch(along + 0.18), leave: touch(along - 0.18) };
  });
}

export interface Projected {
  x: number;
  y: number;
  /** Towards the viewer when above 0. */
  z: number;
  scale: number;
}

export const CAMERA = 4.2;
/** How far down the picture the middle of the brain is. */
export const MIDDLE = 0.48;
/** Pixels to one unit. */
export const zoomFor = (width: number, height: number) => Math.min(width * 0.38, height * 0.56);

/** Turn a point and flatten it onto a screen of the given size. The mesh is
 *  turned the same way on the graphics card, in gl.ts. */
export function project(p: Point3, yaw: number, pitch: number, width: number, height: number): Projected {
  const x = p.x * Math.cos(yaw) + p.z * Math.sin(yaw);
  const z1 = p.z * Math.cos(yaw) - p.x * Math.sin(yaw);
  const y = p.y * Math.cos(pitch) - z1 * Math.sin(pitch);
  const z = z1 * Math.cos(pitch) + p.y * Math.sin(pitch);
  const scale = CAMERA / (CAMERA - z);
  const zoom = zoomFor(width, height) * scale;
  return { x: width / 2 + x * zoom, y: height * MIDDLE - y * zoom, z, scale };
}
