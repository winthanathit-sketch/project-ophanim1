/**
 * The shape of the 3D brain: two folded halves, a cerebellum and a stem, as
 * points and the threads between them. Plain geometry with a fixed seed, so it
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
  /** When it sets off while the brain is put together, 0 to 1. */
  born: number;
}
export interface BrainShape {
  points: BrainPoint[];
  threads: [number, number][];
  /** For each spot, the links it can grow, in the order they appear. */
  links: [number, number][][];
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

/** How far the folds push a point out or in. */
function fold(p: Point3): number {
  const a = Math.sin(p.x * 9 + Math.sin(p.z * 7) * 1.6);
  const b = Math.sin(p.y * 11 + Math.sin(p.x * 6 + p.z * 5) * 1.8);
  return 1 + 0.055 * a * b + 0.03 * Math.sin(p.z * 15 + p.y * 8);
}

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

const LINK_REACH = 0.045;
/** Links a part can still grow, nearest its middle first, so what it learns
 *  spreads outwards. None repeats a thread that is there from the start. */
function linksOf(points: BrainPoint[], threads: [number, number][], spots: Point3[]): [number, number][][] {
  const taken = new Set(threads.map(([a, b]) => `${a}:${b}`));
  return spots.map((spot, owner) => {
    const own = points.map((p, i) => ({ i, d: distance(p, spot) })).filter(({ i }) => points[i].owner === owner).sort((a, b) => a.d - b.d).map(({ i }) => i);
    return own.flatMap((to, n) =>
      own.slice(0, n).filter((from) => distance(points[from], points[to]) < LINK_REACH && !taken.has(`${Math.min(from, to)}:${Math.max(from, to)}`))
        .map((from): [number, number] => [from, to]),
    );
  });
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
  const cortex = sphere(pointCount).map(onBrain);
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
    ...cortex.map((p) => ({ ...p, owner: nearest(p, spots) })),
    ...[...cerebellum, ...stem].map((p) => ({ ...p, owner: -1 })),
  ].map((p) => ({ ...p, born: bornAt(p) * 0.8 + late() * 0.2 }));
  const threads = join(points);
  return { points, threads, links: linksOf(points, threads, spots), spots, routes: layRoutes(points, threads, cortex.length, random) };
}

const LINKS_PER_LESSON = 5;
const LINKS_A_SECOND = 4;

/** How many links a part shows after `lessons`, moving there from `grown` over
 *  `seconds`. The fraction is how far the newest link has reached. */
export function grow(grown: number, lessons: number, room: number, seconds: number): number {
  const goal = Math.min(room, lessons * LINKS_PER_LESSON);
  const step = seconds * LINKS_A_SECOND;
  return grown < goal ? Math.min(goal, grown + step) : Math.max(goal, grown - step);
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
