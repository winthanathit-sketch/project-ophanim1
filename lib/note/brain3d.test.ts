import { expect, it } from "vitest";
import { buildBrain, placePorts, project, type Point3 } from "./brain3d";

const mesh = buildBrain(24);
const corners: Point3[] = Array.from({ length: mesh.heights.length }, (_, i) => ({
  x: mesh.positions[i * 3], y: mesh.positions[i * 3 + 1], z: mesh.positions[i * 3 + 2],
}));

it("builds the same whole brain every time", () => {
  expect(buildBrain(24)).toEqual(mesh);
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

it("gives every scenario a line in and a line out on its own side", () => {
  const ports = placePorts(32);
  expect(ports).toHaveLength(32);
  for (const p of ports) {
    expect(Math.sign(p.enter.x)).toBe(p.side);
    expect(Math.sign(p.leave.x)).toBe(p.side);
    expect(p.enter).not.toEqual(p.leave);
  }
  expect(placePorts(1)).toHaveLength(1);
});

it("stays on the screen from every side, nearer points bigger", () => {
  for (const [width, height] of [[390, 520], [1200, 520]]) {
    for (let yaw = 0; yaw < 6.3; yaw += 0.5) {
      for (const pitch of [-0.9, 0.1, 0.9]) {
        for (const p of corners) {
          const s = project(p, yaw, pitch, width, height);
          expect(s.x > 0 && s.x < width && s.y > 0 && s.y < height).toBe(true);
        }
      }
    }
  }
  const front = project({ x: 0, y: 0, z: 1 }, 0, 0, 100, 100);
  const back = project({ x: 0, y: 0, z: -1 }, 0, 0, 100, 100);
  expect(front.scale).toBeGreaterThan(back.scale);
});
