// The minimum of WebGL2 tooling. All that is drawn is lines, planes, lettering and the person, so
// no library is used.
export type V3 = readonly [number, number, number];
export type M4 = Float32Array;

export interface Prog {
  p: WebGLProgram;
  readonly u: Record<string, WebGLUniformLocation | null>;
}

/**
 * Builds the shaders. The check for success is put off until first use, so that the GPU can prepare
 * programs built one after another in parallel.
 */
export function program(
  gl: WebGL2RenderingContext,
  vs: string,
  fs: string,
  attribs: string[] = [],
): Prog {
  const p = gl.createProgram(),
    parts = [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ].map(([type, src]) => {
      const s = gl.createShader(type as number)!;
      gl.shaderSource(s, `#version 300 es\nprecision highp float;\n${src}`);
      gl.compileShader(s);
      gl.attachShader(p, s);
      return s;
    });
  for (const [i, a] of attribs.entries()) gl.bindAttribLocation(p, i, a);
  gl.linkProgram(p);
  let u: Record<string, WebGLUniformLocation | null> | undefined;
  return {
    p,
    get u() {
      if (u) return u;
      u = {};
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost())
        throw new Error(
          [gl.getProgramInfoLog(p), ...parts.map((s) => gl.getShaderInfoLog(s))]
            .filter(Boolean)
            .join("\n"),
        );
      const n = (gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number) ?? 0;
      for (let i = 0; i < n; i++) {
        const name = gl.getActiveUniform(p, i)!.name.replace("[0]", "");
        u[name] = gl.getUniformLocation(p, name);
      }
      return u;
    },
  };
}

/** One triangle that covers the whole screen, for a program whose only attribute is `a`, its corners. */
export function fullScreen(gl: WebGL2RenderingContext): WebGLVertexArrayObject {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  return vao;
}

export const sub = (a: V3, b: V3): V3 => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
export const add = (a: V3, b: V3): V3 => [
  a[0] + b[0],
  a[1] + b[1],
  a[2] + b[2],
];
export const mulS = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const mix3 = (a: V3, b: V3, t: number): V3 => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (x: number) => {
  x = clamp(x);
  return x * x * (3 - 2 * x);
};

/** The camera of the render: position, point looked at, up vector and vertical field of view. */
export interface Cam {
  eye: V3;
  target: V3;
  up: V3;
  fov: number;
}
/** The camera between two cameras. */
export function mixCam(a: Cam, b: Cam, t: number): Cam {
  return {
    eye: mix3(a.eye, b.eye, t),
    target: mix3(a.target, b.target, t),
    up: norm(mix3(a.up, b.up, t)),
    fov: mix(a.fov, b.fov, t),
  };
}
/** The camera's right, up and backward (toward the viewer) directions. */
export function axes(c: Cam): { x: V3; y: V3; z: V3 } {
  const z = norm(sub(c.eye, c.target)),
    x = norm(cross(c.up, z));
  return { x, y: cross(z, x), z };
}
/**
 * Placement on the screen. The coordinates of the rendered picture (half its height is 1) are
 * scaled by s and shifted by (ox, oy).
 */
export interface Comp {
  s: number;
  ox: number;
  oy: number;
}

export function viewProj(
  c: Cam,
  comp: Comp,
  aspect: number,
  near = 0.05,
  far = 40,
): M4 {
  const { x, y, z } = axes(c);
  const f = 1 / Math.tan((c.fov * Math.PI) / 360);
  const v = [
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    -dot(x, c.eye),
    -dot(y, c.eye),
    -dot(z, c.eye),
    1,
  ];
  const p = [
    (f * comp.s) / aspect,
    0,
    0,
    0,
    0,
    f * comp.s,
    0,
    0,
    -comp.ox / aspect,
    -comp.oy,
    (far + near) / (near - far),
    -1,
    0,
    0,
    (2 * far * near) / (near - far),
    0,
  ];
  const o = new Float32Array(16);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++)
      o[i * 4 + j] =
        p[j] * v[i * 4] +
        p[4 + j] * v[i * 4 + 1] +
        p[8 + j] * v[i * 4 + 2] +
        p[12 + j] * v[i * 4 + 3];
  return o;
}

export const hex = (h: string): V3 =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as unknown as V3;
