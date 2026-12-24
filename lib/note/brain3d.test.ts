import { expect, it } from "vitest";
import { arrived, buildBrain, onItsWay, project } from "./brain3d";

const brain = buildBrain(24, 600);

it("builds the same brain every time, with a place for every scenario", () => {
  expect(buildBrain(24, 600)).toEqual(brain);
  expect(brain.spots).toHaveLength(24);
  const owners = new Set(brain.points.map((p) => p.owner));
  for (let i = 0; i < 24; i++) expect(owners.has(i)).toBe(true);
  expect(brain.threads.length).toBeGreaterThan(400);
  expect(brain.threads.every(([a, b]) => a !== b && b < brain.points.length)).toBe(true);
});

it("lays routes for the signals along the threads only", () => {
  const joined = new Set(brain.threads.flatMap(([a, b]) => [`${a}:${b}`, `${b}:${a}`]));
  expect(brain.routes.length).toBeGreaterThan(50);
  for (const route of brain.routes) {
    for (let i = 1; i < route.length; i++) {
      if (route[i] !== route[i - 1]) expect(joined.has(`${route[i - 1]}:${route[i]}`)).toBe(true);
    }
  }
});

it("leaves a groove between the halves", () => {
  const cortex = brain.points.filter((p) => p.owner >= 0);
  expect(cortex.every((p) => Math.abs(p.x) >= 0.05)).toBe(true);
});

it("stays on the screen from every side, nearer points bigger", () => {
  for (let yaw = 0; yaw < 6.3; yaw += 0.7) {
    for (const p of brain.points) {
      const s = project(p, yaw, 0.2, 390, 420);
      expect(s.x).toBeGreaterThan(0);
      expect(s.x).toBeLessThan(390);
      expect(s.y).toBeGreaterThan(0);
      expect(s.y).toBeLessThan(420);
    }
  }
  const front = project({ x: 0, y: 0, z: 1 }, 0, 0, 100, 100);
  const back = project({ x: 0, y: 0, z: -1 }, 0, 0, 100, 100);
  expect(front.scale).toBeGreaterThan(back.scale);
  expect(front.depth).toBeGreaterThan(back.depth);
});

it("winds lines along the folds, each on one half only", () => {
  expect(brain.folds.length).toBeGreaterThan(1500);
  for (const { a, b, owner } of brain.folds) {
    expect(a.x * b.x).toBeGreaterThan(0);
    expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)).toBeLessThan(0.15);
    expect(owner).toBeGreaterThanOrEqual(0);
  }
});

it("starts empty, and ends with every piece exactly in place", () => {
  for (const p of brain.points) {
    expect(p.born >= 0 && p.born <= 1).toBe(true);
    expect(arrived(p.born, 0)).toBe(0);
    expect(arrived(p.born, 1)).toBe(1);
  }
  const p = brain.points[5];
  expect(onItsWay(p, 1)).toBe(p);
  const away = (here: number) => {
    const q = onItsWay(p, here);
    return Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
  };
  expect(away(0)).toBeGreaterThan(away(0.6));
  expect(away(0.6)).toBeGreaterThan(away(0.95));
});
