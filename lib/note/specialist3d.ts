/**
 * The AI drawn in 3D as a security specialist: head, shoulders, glasses, a
 * headset and a shield, as points and the threads between them. Plain geometry,
 * so it looks the same every time and can be tested without a screen.
 */
export interface Point3 {
  x: number;
  y: number;
  z: number;
}
export interface BodyPoint extends Point3 {
  /** Glasses, headset and shield, which glow. */
  bright: boolean;
}
export interface SpecialistShape {
  points: BodyPoint[];
  threads: [number, number][];
  spots: Point3[];
  /** Where the knowledge flows to. */
  head: Point3;
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** Even points on a unit sphere. */
function sphere(count: number): Point3[] {
  return Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(1 - y * y);
    return { x: Math.cos(i * GOLDEN) * r, y, z: Math.sin(i * GOLDEN) * r };
  });
}

const distance = (a: Point3, b: Point3) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

/** The two closest later neighbours of each point, when close enough. */
function join(points: Point3[], reach = 0.012): [number, number][] {
  const threads: [number, number][] = [];
  for (let i = 0; i < points.length; i++) {
    const near: { j: number; d: number }[] = [];
    for (let j = i + 1; j < points.length; j++) {
      const d = distance(points[i], points[j]);
      if (d < reach) near.push({ j, d });
    }
    near.sort((a, b) => a.d - b.d);
    for (const { j } of near.slice(0, 2)) threads.push([i, j]);
  }
  return threads;
}

/** Points around a closed outline at one height, squared off by `power`. */
function ring(count: number, y: number, w: number, d: number, power: number): Point3[] {
  const bend = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / power);
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    return { x: bend(Math.cos(a)) * w, y, z: bend(Math.sin(a)) * d - 0.02 };
  });
}

/** A head with a narrow chin and a nose. Its middle is at HEAD. */
function onHead(p: Point3): Point3 {
  const jaw = p.y < 0 ? 1 + p.y * 0.34 : 1;
  const nose = p.z > 0 ? 0.075 * Math.exp(-((p.x * 5.5) ** 2) - ((p.y + 0.12) * 5) ** 2) : 0;
  return { x: p.x * 0.29 * jaw, y: HEAD.y + p.y * 0.38, z: p.z * 0.33 * (jaw * 0.4 + 0.6) + nose };
}

/** Half width and depth of the neck and body at each height. */
const BODY: [y: number, w: number, d: number][] = [
  [0.38, 0.12, 0.12], [0.24, 0.135, 0.13], [0.17, 0.2, 0.15], [0.11, 0.38, 0.18], [0.04, 0.56, 0.21],
  [-0.06, 0.67, 0.24], [-0.2, 0.7, 0.26], [-0.45, 0.66, 0.27], [-0.9, 0.6, 0.25],
];
const ROWS = 26;
const AROUND = 44;

/** The body as an even net: rows of points, each joined round and down. */
function buildBody(): { points: Point3[]; threads: [number, number][] } {
  const [top, bottom] = [BODY[0][0], BODY[BODY.length - 1][0]];
  const points = Array.from({ length: ROWS }, (_, r) => {
    const y = top + ((bottom - top) * r) / (ROWS - 1);
    const k = Math.min(BODY.length - 2, BODY.findLastIndex((b) => b[0] >= y));
    const [a, b] = [BODY[k], BODY[k + 1]];
    const t = (a[0] - y) / (a[0] - b[0]);
    const ease = t * t * (3 - 2 * t);
    return ring(AROUND, y, a[1] + (b[1] - a[1]) * ease, a[2] + (b[2] - a[2]) * ease, 2.2);
  }).flat();
  const threads = points.flatMap((_, i): [number, number][] => {
    const row = Math.floor(i / AROUND);
    const round: [number, number] = [i, row * AROUND + ((i + 1) % AROUND)];
    return row < ROWS - 1 ? [round, [i, i + AROUND]] : [round];
  });
  return { points, threads };
}
const HEAD: Point3 = { x: 0, y: 0.68, z: 0 };

const line = (count: number, at: (t: number) => Point3) => Array.from({ length: count }, (_, i) => at(i / (count - 1)));

/** The gear that shows the trade: glasses, headset, and a shield with a tick. */
function gear(): Point3[] {
  const glasses = [0.77, 0.73, 0.69].flatMap((y) =>
    line(34, (t) => {
      const a = Math.PI * (0.12 + 0.76 * t);
      return { x: Math.cos(a) * 0.3, y, z: Math.sin(a) * 0.335 + 0.02 };
    }),
  );
  const band = line(46, (t) => ({ x: Math.cos(Math.PI * t) * 0.34, y: HEAD.y + Math.sin(Math.PI * t) * 0.44, z: -0.03 }));
  const cups = [-1, 1].flatMap((side) =>
    [0.05, 0.09].flatMap((r) => line(18, (t) => ({ x: side * 0.335, y: 0.68 + Math.sin(t * Math.PI * 2) * r, z: Math.cos(t * Math.PI * 2) * r - 0.03 }))),
  );
  const microphone = line(18, (t) => ({ x: 0.335 - t * 0.24, y: 0.62 - t * 0.13, z: t * 0.36 }));
  const front = 0.31;
  const shield = [1, 0.86].flatMap((k) =>
    [-1, 1].flatMap((side) => [
      ...line(12, (t) => ({ x: side * t * 0.17 * k, y: -0.33 + (0.17 - 0.035 * t) * k, z: front })),
      ...line(26, (t) => ({ x: side * 0.17 * k * Math.cos(t ** 1.7 * (Math.PI / 2)), y: -0.33 + (0.135 - 0.36 * t) * k, z: front })),
    ]),
  );
  const tick = [
    ...line(9, (t) => ({ x: -0.075 + t * 0.055, y: -0.34 - t * 0.055, z: front })),
    ...line(16, (t) => ({ x: -0.02 + t * 0.105, y: -0.395 + t * 0.13, z: front })),
  ];
  const lapels = [-1, 1].flatMap((side) => line(20, (t) => ({ x: side * (0.13 - t * 0.12), y: 0.18 - t * 0.28, z: 0.16 + t * 0.09 })));
  return [...glasses, ...band, ...cups, ...microphone, ...shield, ...tick, ...lapels];
}

/** Spots down both sides of the figure, so none hides the face or shield. */
function placeSpots(count: number): Point3[] {
  return Array.from({ length: count }, (_, i) => {
    const side = i < count / 2 ? -1 : 1;
    const half = Math.ceil(count / 2);
    const t = (i % half) / Math.max(1, half - 1);
    const lane = i % 3;
    return { x: side * (0.86 + lane * 0.19), y: 0.98 - t * 1.72, z: 0.4 * Math.sin(i * 2.4) };
  });
}

/** Build the security specialist, with one spot of knowledge per scenario
 *  floating beside the head and shoulders. */
export function buildSpecialist(spotCount: number, headPoints = 620): SpecialistShape {
  const head = sphere(headPoints).map(onHead);
  const body = buildBody();
  const extra = gear();
  const points = [
    ...[...head, ...body.points].map((p) => ({ ...p, bright: false })),
    ...extra.map((p) => ({ ...p, bright: true })),
  ];
  const shift = (threads: [number, number][], by: number) => threads.map(([a, b]): [number, number] => [a + by, b + by]);
  const threads = [
    ...join(head),
    ...shift(body.threads, head.length),
    // Gear is joined only to itself, so its outlines stay clean.
    ...shift(join(extra, 0.0022), head.length + body.points.length),
  ];
  return { points, threads, spots: placeSpots(spotCount), head: HEAD };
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
  const zoom = (Math.min(width * 0.31, height * 0.42) * CAMERA) / (CAMERA - z);
  return {
    x: width / 2 + x * zoom,
    y: height * 0.52 - y * zoom,
    depth: Math.min(1, Math.max(0, (z + 1.2) / 2.4)),
    scale: CAMERA / (CAMERA - z),
  };
}
