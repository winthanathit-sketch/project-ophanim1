import { CAMERA, MIDDLE, zoomFor, type BrainMesh } from "@/lib/note/brain3d";
import type { View } from "./paint";

/** Room for every spot and the part of none. */
const COLOURS = 64;

const VERTEX = `#version 300 es
in vec3 position;
in vec3 normal;
in float height;
in vec2 grid;
in float owner;
uniform vec2 turn;
uniform vec2 zoom;
uniform float lift;
uniform vec4 colours[${COLOURS}];
out vec3 vNormal;
out vec3 vPlace;
out vec3 vEye;
out float vHeight;
out vec2 vGrid;
out vec4 vColour;
vec3 spin(vec3 p) {
  float x = p.x * cos(turn.x) + p.z * sin(turn.x);
  float z = p.z * cos(turn.x) - p.x * sin(turn.x);
  return vec3(x, p.y * cos(turn.y) - z * sin(turn.y), z * cos(turn.y) + p.y * sin(turn.y));
}
void main() {
  vec3 p = spin(position);
  float w = (${CAMERA.toFixed(1)} - p.z) / ${CAMERA.toFixed(1)};
  vNormal = spin(normal);
  vPlace = position;
  vEye = vec3(0.0, 0.0, ${CAMERA.toFixed(1)}) - p;
  vHeight = height;
  vGrid = grid;
  vColour = colours[int(owner + 0.5)];
  gl_Position = vec4(p.xy * zoom + vec2(0.0, lift * w), -p.z * 0.4 * w, w);
}`;

/** Dark folded glass under a glowing net. The net takes the colour of the spot
 *  that owns each part, and light runs along the threads of a part while it is being learned. */
const FRAGMENT = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vPlace;
in vec3 vEye;
in float vHeight;
in vec2 vGrid;
in vec4 vColour;
uniform float time;
uniform float pixel;
out vec4 colour;
void main() {
  vec3 n = normalize(vNormal);
  vec3 eye = normalize(vEye);
  vec3 light = normalize(vec3(-0.45, 0.8, 0.6));
  float key = max(0.0, dot(n, light));
  float shine = pow(max(0.0, dot(n, normalize(light + eye))), 30.0);
  float rim = pow(1.0 - max(0.0, dot(n, eye)), 2.4);
  float ridge = smoothstep(0.15, 0.95, vHeight);
  vec3 tint = vColour.rgb;
  float power = vColour.a;

  vec3 c = mix(vec3(0.03, 0.07, 0.2), tint * 0.2, 0.6) * (0.2 + 1.35 * key) * mix(0.16, 1.15, ridge);
  c += mix(vec3(0.5, 0.7, 1.0), tint, 0.5) * shine * 0.22 * ridge;
  c += tint * rim * 0.42;

  vec2 cell = 1.0 / max(fwidth(vGrid), vec2(1e-4)) / pixel;
  vec2 off = abs(fract(vGrid - 0.5) - 0.5) * cell;
  // Thinner and fainter where squares are small, so the net never fills in.
  float room = smoothstep(3.0, 15.0, min(cell.x, cell.y));
  float d = min(off.x, off.y);
  float thread = (1.0 - smoothstep(0.1, 0.95, d)) * mix(0.35, 1.0, room);
  float halo = exp(-d * 0.6) * 0.2 * room;
  float node = (1.0 - smoothstep(0.7, 1.9, length(off))) * room;
  float run = off.x < off.y ? vGrid.y : vGrid.x;
  float lane = off.x < off.y ? floor(vGrid.x + 0.5) : floor(vGrid.y + 0.5) + 7.0;
  float pulse = pow(0.5 + 0.5 * sin(run * 0.7 - time * 2.4 + lane * 2.1), 22.0) * step(1.7, power);
  float strength = power * (0.3 + 0.7 * ridge) + pulse * 0.8;
  c += tint * (thread * strength * 1.35 + halo * (power + pulse * 2.0));
  c += mix(tint, vec3(1.0), 0.4) * node * (0.12 + power * 0.75);
  colour = vec4(c, 1.0) * 0.96;
}`;

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

function link(gl: WebGL2RenderingContext): WebGLProgram | null {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  if (!vertex || !fragment) return null;
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

export interface BrainRenderer {
  /** Draw the brain on its own see-through canvas, or null when it cannot. */
  draw: (view: View, ratio: number, colours: Float32Array) => HTMLCanvasElement | null;
  dispose: () => void;
}

/** Null without WebGL 2 or a graphics card to run it smoothly; the page then
 *  draws dots instead. */
export function brainRenderer(mesh: BrainMesh): BrainRenderer | null {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, failIfMajorPerformanceCaveat: true });
  const program = gl && link(gl);
  if (!gl || !program) return null;
  gl.useProgram(program);
  const feed = (name: string, data: Float32Array, size: number) => {
    const at = gl.getAttribLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0);
  };
  feed("position", mesh.positions, 3);
  feed("normal", mesh.normals, 3);
  feed("height", mesh.heights, 1);
  feed("grid", mesh.grid, 2);
  feed("owner", mesh.owners, 1);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.triangles, gl.STATIC_DRAW);
  gl.enable(gl.DEPTH_TEST);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const [turn, zoom, lift, time, pixel, palette] = ["turn", "zoom", "lift", "time", "pixel", "colours"].map(uniform);

  return {
    draw(view, ratio, colours) {
      if (gl.isContextLost()) return null;
      const width = Math.round(view.width * ratio);
      const height = Math.round(view.height * ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const unit = zoomFor(view.width, view.height) * 2;
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(turn, view.yaw, view.pitch);
      gl.uniform2f(zoom, unit / view.width, unit / view.height);
      gl.uniform1f(lift, 1 - 2 * MIDDLE);
      gl.uniform1f(time, view.time);
      gl.uniform1f(pixel, ratio);
      gl.uniform4fv(palette, colours.subarray(0, COLOURS * 4));
      gl.drawElements(gl.TRIANGLES, mesh.triangles.length, gl.UNSIGNED_INT, 0);
      return canvas;
    },
    dispose: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
  };
}
