import { expect, it } from "vitest";
import { buildBrain, placePorts, placeSpots, project, type Point3 } from "./brain3d";

const spots = placeSpots(32);
const mesh = buildBrain(spots, 24);
const corners: Point3[] = Array.from({ length: mesh.heights.length }, (_, i) => ({
  x: mesh.positions[i * 3], y: mesh.positions[i * 3 + 1], z: mesh.positions[i * 3 + 2],
}));

it("builds the same whole brain every time", () => {
  expect(buildBrain(spots, 24)).toEqual(mesh);
  expect(mesh.positions.every(Number.isFinite)).toBe(true);
  expect(mesh.triangles.every((i) => i < corners.length)).toBe(true);
  for (let i = 0; i < corners.length; i++) {
    expect(Math.hypot(...mesh.normals.slice(i * 3, i * 3 + 3))).toBeCloseTo(1, 3);
  }
});

it("faces outwards on both halves", () => {
  for (const side of [-1, 1]) {
    const outer = corners.map((p, i) => ({ p, i })).filter(({ p }) => p.x * side > 0.4);
    const right = outer.filter(({ i }) => mesh.normals[i * 3] * side > 0);
    expect(right.length / outer.length).toBeGreaterThan(0.95);
  }
});

it("has folds with grooves between them, and a gap between the halves", () => {
  expect(mesh.heights.some((h) => h < 0.25)).toBe(true);
  expect(mesh.heights.some((h) => h > 0.95)).toBe(true);
  expect(corners.filter((p) => p.y > 0.2).every((p) => Math.abs(p.x) > 0.005)).toBe(true);
});

it("gives every scenario its own part of the brain, and some to none", () => {
  const owners = new Set(mesh.owners);
  expect(spots).toHaveLength(32);
  for (let i = 0; i <= 32; i++) expect(owners.has(i)).toBe(true);
});

it("gives every scenario a place at the edge, shared between both sides", () => {
  const ports = placePorts(spots, 0.6, 0.2);
  expect(new Set(ports.map((p) => `${p.side}:${p.row}`)).size).toBe(32);
  expect(ports.filter((p) => p.side === 1)).toHaveLength(16);
  expect(ports.every((p) => p.row > 0 && p.row < 1)).toBe(true);
  expect(placePorts(placeSpots(1), 0, 0)).toHaveLength(1);
});

it("stays on the screen from every side, nearer points bigger", () => {
  for (const [width, height] of [[390, 520], [1200, 520]]) {
    for (let yaw = 0; yaw < 6.3; yaw += 0.5) {
      for (const pitch of [-0.9, 0.1, 0.9]) {
        // One check for each view: a check for each corner is far too slow.
        const outside = corners.filter((p) => {
          const s = project(p, yaw, pitch, width, height);
          return s.x <= 0 || s.x >= width || s.y <= 0 || s.y >= height;
        });
        expect(outside).toEqual([]);
      }
    }
  }
  const front = project({ x: 0, y: 0, z: 1 }, 0, 0, 100, 100);
  const back = project({ x: 0, y: 0, z: -1 }, 0, 0, 100, 100);
  expect(front.scale).toBeGreaterThan(back.scale);
});
