import { CAMERA, MIDDLE, zoomFor, type BrainMesh } from "@/lib/note/brain3d";
import type { View } from "./paint";

const VERTEX = `#version 300 es
in vec3 position;
in vec3 normal;
in float height;
uniform vec2 turn;
uniform vec2 zoom;
uniform float lift;
out vec3 vNormal;
out vec3 vPlace;
out vec3 vEye;
out float vHeight;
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
  gl_Position = vec4(p.xy * zoom + vec2(0.0, lift * w), -p.z * 0.4 * w, w);
}`;

/** Glassy blue folds lit from above, with light running along the grooves. */
const FRAGMENT = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vPlace;
in vec3 vEye;
in float vHeight;
uniform float time;
uniform float busy;
out vec4 colour;
void main() {
  vec3 n = normalize(vNormal);
  vec3 eye = normalize(vEye);
  float key = max(0.0, dot(n, normalize(vec3(-0.45, 0.8, 0.6))));
  float fill = max(0.0, dot(n, normalize(vec3(0.8, -0.1, 0.4))));
  float shine = pow(max(0.0, dot(n, normalize(normalize(vec3(-0.45, 0.8, 0.6)) + eye))), 42.0);
  float rim = pow(1.0 - max(0.0, dot(n, eye)), 2.6);
  float ridge = smoothstep(0.15, 0.95, vHeight);
  vec3 base = mix(vec3(0.05, 0.14, 0.42), vec3(0.36, 0.2, 0.72), clamp(0.5 - vPlace.z * 0.55, 0.0, 1.0));
  vec3 c = base * (0.22 + 1.25 * key + 0.35 * fill) * mix(0.25, 1.15, ridge);
  c += vec3(0.65, 0.85, 1.0) * shine * 0.5 * ridge;
  c += vec3(0.2, 0.62, 1.0) * rim * 0.85;
  float flow = sin(vPlace.z * 9.0 + vPlace.y * 5.0 - time * 2.2) * sin(vPlace.y * 7.0 - vPlace.x * 6.0 + time * 1.3);
  float groove = 1.0 - smoothstep(0.1, 0.62, vHeight);
  c += vec3(0.15, 0.85, 1.0) * groove * (0.22 + smoothstep(0.15, 0.9, flow) * (1.1 + busy));
  colour = vec4(c, 1.0);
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
  draw: (view: View, ratio: number, busy: boolean) => HTMLCanvasElement | null;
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
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.triangles, gl.STATIC_DRAW);
  gl.enable(gl.DEPTH_TEST);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const [turn, zoom, lift, time, busyAt] = ["turn", "zoom", "lift", "time", "busy"].map(uniform);

  return {
    draw(view, ratio, busy) {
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
      gl.uniform1f(busyAt, busy ? 1 : 0);
      gl.drawElements(gl.TRIANGLES, mesh.triangles.length, gl.UNSIGNED_INT, 0);
      return canvas;
    },
    dispose: () => gl.getExtension("WEBGL_lose_context")?.loseContext(),
  };
}
