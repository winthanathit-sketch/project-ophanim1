import { expect, it } from "vitest";
import { buildSpecialist, project } from "./specialist3d";

const shape = buildSpecialist(32);

it("builds the same figure every time, with a place for every scenario", () => {
  expect(buildSpecialist(32)).toEqual(shape);
  expect(shape.spots).toHaveLength(32);
  expect(shape.points.some((p) => p.bright)).toBe(true);
  expect(shape.threads.length).toBeGreaterThan(1000);
  expect(shape.threads.every(([a, b]) => a !== b && b < shape.points.length)).toBe(true);
});

it("joins gear only to gear, so its outline stays clean", () => {
  expect(shape.threads.every(([a, b]) => shape.points[a].bright === shape.points[b].bright)).toBe(true);
});

it("keeps every spot of knowledge outside the head", () => {
  const { head } = shape;
  for (const s of shape.spots) expect(Math.hypot(s.x - head.x, s.y - head.y, s.z - head.z)).toBeGreaterThan(0.3);
});

it("stays on the screen from every side, nearer points bigger", () => {
  for (const [width, height] of [[390, 520], [1200, 520]]) {
    for (let yaw = 0; yaw < 6.3; yaw += 0.5) {
      for (const p of [...shape.points, ...shape.spots]) {
        const s = project(p, yaw, 0.12, width, height);
        expect(s.x).toBeGreaterThan(0);
        expect(s.x).toBeLessThan(width);
        expect(s.y).toBeGreaterThan(0);
        expect(s.y).toBeLessThan(height);
      }
    }
  }
  const front = project({ x: 0, y: 0, z: 1 }, 0, 0, 100, 100);
  const back = project({ x: 0, y: 0, z: -1 }, 0, 0, 100, 100);
  expect(front.scale).toBeGreaterThan(back.scale);
  expect(front.depth).toBeGreaterThan(back.depth);
});
