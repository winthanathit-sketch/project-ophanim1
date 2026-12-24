/**
 * The shape of the 3D brain: two folded halves, a cerebellum and a stem, as
 * points, the threads between them and the lines along the folds. Plain geometry with a fixed seed, so it
 * looks the same every time and can be tested without a screen.
 */
export interface Point3 {
  x: number;
  y: number;
  z: number;
}
export interface BrainPoint extends Point3 {
  /** Which spot (scenario) this part of the brain belongs to, or -1. */
  owner: number;
  /** 0 at the bottom of a fold, 1 on top of one. */
  ridge: number;
  /** When it sets off while the brain is put together, 0 to 1. */
  born: number;
}
/** A short piece of a line that winds along a fold. */
export interface FoldLine {
  a: Point3;
  b: Point3;
  owner: number;
  born: number;
}
export interface BrainShape {
  points: BrainPoint[];
  threads: [number, number][];
  folds: FoldLine[];
  spots: Point3[];
  /** Routes along the threads for the signals, as runs of point numbers. */
  routes: number[][];
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** Small repeatable random numbers. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** Even points on a unit sphere. */
function sphere(count: number): Point3[] {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(1 - y * y);
    return { x: Math.cos(i * GOLDEN) * r, y, z: Math.sin(i * GOLDEN) * r };
  });
}

/** Waves of one length, each running its own way. */
const WAVES = (() => {
  // This start gives long folds that run on, not rings.
  const random = seeded(78);
  return sphere(16).map((d) => ({ x: d.x * 17, y: d.y * 17, z: d.z * 17, start: random() * Math.PI * 2 }));
})();

/** A winding pattern over the brain, 0 along the bottom of every fold. Waves
 *  of one length that cross from all sides add up to a maze, as folds do. */
const winding = (p: Point3) =>
  WAVES.reduce((sum, w) => sum + Math.cos(p.x * w.x + p.y * w.y + p.z * w.z + w.start), 0) / 4;

/** Round tops with narrow valleys between them, 0 to 1. */
const ridgeAt = (p: Point3) => Math.sqrt(Math.min(1, Math.abs(winding(p)) * 1.5));

/** How far the folds push a point out or in. */
const fold = (p: Point3) => 0.89 + 0.15 * ridgeAt(p);

/** A sphere point moved onto the brain. y is up and z is the front. */
export function onBrain(p: Point3): Point3 {
  const k = fold(p);
  const side = p.x < 0 ? -1 : 1;
  const under = p.y < 0 ? 0.62 : 0.86;
  // The halves meet in a groove that is deepest along the top.
  const groove = 0.05 + 0.05 * Math.max(0, p.y);
  const narrow = 1 - 0.14 * Math.max(0, p.z);
  return { x: p.x * 0.8 * k * narrow + side * groove, y: p.y * under * k + 0.1, z: p.z * 1.12 * k };
}

const distance = (a: Point3, b: Point3) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

function nearest(p: Point3, list: Point3[]): number {
  let best = 0;
  for (let i = 1; i < list.length; i++) if (distance(p, list[i]) < distance(p, list[best])) best = i;
  return best;
}

/** The two closest later neighbours of each point, when close enough. */
function join(points: Point3[]): [number, number][] {
  const threads: [number, number][] = [];
  for (let i = 0; i < points.length; i++) {
    const near: { j: number; d: number }[] = [];
    for (let j = i + 1; j < points.length; j++) {
      const d = distance(points[i], points[j]);
      if (d < 0.02) near.push({ j, d });
    }
    near.sort((a, b) => a.d - b.d);
    for (const { j } of near.slice(0, 2)) threads.push([i, j]);
  }
  return threads;
}

/** The brain is put together from the stem up, front and back alike. */
const bornAt = (p: Point3) => Math.min(1, Math.max(0, (p.y + 1) / 2.05));

/** A sphere cut into small triangles. */
function triangles(rounds: number): [Point3, Point3, Point3][] {
  const top = { x: 0, y: 1, z: 0 };
  const under = { x: 0, y: -1, z: 0 };
  const belt = [{ x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }];
  const middle = (a: Point3, b: Point3): Point3 => {
    const m = { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
    const r = Math.hypot(m.x, m.y, m.z);
    return { x: m.x / r, y: m.y / r, z: m.z / r };
  };
  let all = belt.flatMap((p, i): [Point3, Point3, Point3][] => [[top, p, belt[(i + 1) % 4]], [under, p, belt[(i + 1) % 4]]]);
  for (let k = 0; k < rounds; k++) {
    all = all.flatMap(([a, b, c]): [Point3, Point3, Point3][] => {
      const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
      return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]];
    });
  }
  return all;
}

/** Heights of the winding pattern that get a line: both banks of a valley. */
const BANKS = [-0.16, 0.16];

/** Where between two points the pattern passes a height, found by halving. */
function crossing(a: Point3, b: Point3, height: number, rising: boolean): Point3 {
  const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });
  let [low, high] = [0, 1];
  for (let k = 0; k < 6; k++) {
    const t = (low + high) / 2;
    if (winding(at(t)) < height === rising) low = t;
    else high = t;
  }
  return at((low + high) / 2);
}

/** Lines along the folds, found where the pattern crosses a height inside each
 *  small triangle. */
function traceFolds(spots: Point3[]): FoldLine[] {
  // The halves are apart, so no line may cross from one to the other.
  const cells = triangles(5).filter((t) => t.every((p) => p.x > -1e-9) || t.every((p) => p.x < 1e-9));
  const lines: FoldLine[] = [];
  for (const cell of cells) {
    const heights = cell.map(winding);
    // A point exactly on the middle line belongs to the half of its triangle.
    const side = cell.some((p) => p.x > 1e-9) ? 1e-6 : -1e-6;
    for (const bank of BANKS) {
      const cuts = [[0, 1], [1, 2], [2, 0]].flatMap(([i, j]): Point3[] => {
        const [from, to] = [heights[i] - bank, heights[j] - bank];
        if (from < 0 === to < 0) return [];
        const p = crossing(cell[i], cell[j], bank, from < 0);
        return [{ ...p, x: p.x + side }];
      });
      if (cuts.length !== 2) continue;
      const [a, b] = cuts.map(onBrain);
      lines.push({ a, b, owner: nearest(a, spots), born: bornAt(a) });
    }
  }
  return lines;
}

const ROUTES = 90;
const ROUTE_LENGTH = 18;

/** Routes that follow the threads and keep going roughly straight on. */
function layRoutes(points: Point3[], threads: [number, number][], from: number, random: () => number): number[][] {
  const next: number[][] = points.map(() => []);
  for (const [a, b] of threads) {
    next[a].push(b);
    next[b].push(a);
  }
  const ahead = (a: Point3, b: Point3, c: Point3) =>
    (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) + (b.z - a.z) * (c.z - b.z);
  return Array.from({ length: ROUTES }, () => {
    const start = Math.floor(random() * from);
    const route = [start, next[start][Math.floor(random() * next[start].length)] ?? start];
    while (route.length < ROUTE_LENGTH) {
      const [a, b] = route.slice(-2);
      const choices = next[b].filter((c) => !route.includes(c));
      if (choices.length === 0) break;
      route.push(choices.reduce((best, c) => (ahead(points[a], points[b], points[c]) > ahead(points[a], points[b], points[best]) ? c : best)));
    }
    return route;
  });
}

/** Build a brain with one spot per scenario; neighbours in the list sit close
 *  together, so an area of knowledge is an area of the brain. */
export function buildBrain(spotCount: number, pointCount = 1500): BrainShape {
  const random = seeded(7);
  const spots = sphere(spotCount).map((p) => onBrain({ ...p, y: p.y * 0.92 + 0.06 }));
  const round = sphere(pointCount);
  const cortex = round.map(onBrain);
  const cerebellum = sphere(Math.round(pointCount * 0.16)).map((p) => ({
    x: p.x * 0.46,
    y: p.y * 0.24 - 0.5 + 0.015 * Math.sin(p.y * 40),
    z: p.z * 0.32 - 0.66,
  }));
  const stem = Array.from({ length: Math.round(pointCount * 0.05) }, () => {
    const t = random();
    const a = random() * Math.PI * 2;
    const r = 0.13 - 0.04 * t;
    return { x: Math.cos(a) * r, y: -0.45 - t * 0.55, z: Math.sin(a) * r - 0.25 - t * 0.1 };
  });
  const late = seeded(11);
  const points = [
    ...cortex.map((p, i) => ({ ...p, owner: nearest(p, spots), ridge: ridgeAt(round[i]) })),
    ...[...cerebellum, ...stem].map((p) => ({ ...p, owner: -1, ridge: 0.6 })),
  ].map((p) => ({ ...p, born: bornAt(p) * 0.8 + late() * 0.2 }));
  const threads = join(points);
  return { points, threads, folds: traceFolds(spots), spots, routes: layRoutes(points, threads, cortex.length, random) };
}

/** How long one piece takes to reach its place, as a share of the whole. */
const FLIGHT = 0.42;

/** How far a piece has come when the brain is `built` (0 to 1) put together:
 *  0 before it sets off, 1 in place. It slows down as it arrives. */
export function arrived(born: number, built: number): number {
  const t = Math.min(1, Math.max(0, (built - born * (1 - FLIGHT)) / FLIGHT));
  return 1 - (1 - t) ** 3;
}

/** Where a piece is on its way in: it spirals down from far outside. */
export function onItsWay(p: Point3, here: number): Point3 {
  if (here >= 1) return p;
  const away = 1 - here;
  const turn = away * 2.6;
  const far = 1 + away * 1.5;
  return {
    x: (p.x * Math.cos(turn) - p.z * Math.sin(turn)) * far,
    y: p.y * (1 + away * 0.5) + away * 0.35,
    z: (p.x * Math.sin(turn) + p.z * Math.cos(turn)) * far,
  };
}

export interface Projected {
  x: number;
  y: number;
  /** 0 at the back, 1 at the front. */
  depth: number;
  scale: number;
}

const CAMERA = 4.2;

/** Turn a point and flatten it onto a screen of the given size. */
export function project(p: Point3, yaw: number, pitch: number, width: number, height: number): Projected {
  const x = p.x * Math.cos(yaw) + p.z * Math.sin(yaw);
  const z1 = p.z * Math.cos(yaw) - p.x * Math.sin(yaw);
  const y = p.y * Math.cos(pitch) - z1 * Math.sin(pitch);
  const z = z1 * Math.cos(pitch) + p.y * Math.sin(pitch);
  const zoom = (Math.min(width * 0.36, height * 0.42) * CAMERA) / (CAMERA - z);
  return {
    x: width / 2 + x * zoom,
    y: height * 0.47 - y * zoom,
    depth: Math.min(1, Math.max(0, (z + 1.2) / 2.4)),
    scale: CAMERA / (CAMERA - z),
  };
}
