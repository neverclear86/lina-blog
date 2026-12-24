// The stage. The floor, walls, painted bands, huge lettering and lines are drawn with the same
// camera as the render.

import { stageAsset } from "../assets";
import {
  cross,
  dot,
  hex,
  type M4,
  norm,
  type Prog,
  program,
  sub,
  type V3,
} from "./core";
import { inflate } from "./pack";
import typeIndex from "./type-index.json";

export const INK = hex("#17181B"),
  IVORY = hex("#ECEAE5"),
  COMMENT = hex("#A3A3A0"),
  KEY = hex("#E8731A"),
  BLUE = hex("#1677FF");
type SignKey = keyof typeof typeIndex.signs;

/** Lettering placed on a plane. */
export interface Sign {
  key: SignKey;
  o: V3;
  r: V3;
  u: V3;
  size: number;
  color: V3;
  dot?: V3;
  alpha: number;
  hatch?: number;
  /** Appears from the left over 0..1. */ show: number;
  center?: boolean;
  /**
   * Lettering that floats facing the screen. The floor and walls do not hide it.
   */
  flat?: boolean;
  /**
   * Filled lettering on a painted band. It appears after the band has arrived.
   */
  onBand?: boolean;
  /** Visible only while grabbing and turning. */ spin?: boolean;
}
export interface Look {
  bg: V3;
  lit: V3;
  line: V3;
  pool: V3 /* x, z, radius */;
  poolGain: number;
  /**
   * Center x on the wall, slope on the wall, slope on the floor, and half width.
   */
  band: readonly [number, number, number, number];
  bandShow: number;
  bandColor: V3;
  /** The second band (Mia's blue). */ band2: readonly [
    number,
    number,
    number,
    number,
  ];
  band2Show: number;
  band2Color: V3;
  grid: number;
  /** The strength of the ring of tick marks on the floor, and its center (x, z). */ ring: number;
  dial: readonly [number, number];
  /** How strongly the far side sinks. */ fog: number;
  /**
   * The strength of the fasteners on the wall panels. Removed in shots where they come right behind
   * the big name.
   */
  bolts: number;
  /**
   * The strength of the light tubes. The light they cast on the surrounding wall remains.
   */
  tubes: number;
  /** The light tube on the back wall: x and strength. */ lamp: readonly [
    number,
    number,
  ];
}

const VS_WORLD = `
in vec3 a; uniform mat4 vp; out vec3 w;
void main(){ w = a; gl_Position = vp * vec4(a, 1.); }`;

/**
 * Weakens the lines and bands that come under the text. quiet is the strength for the left and
 * right sides of the screen, res is the number of pixels of the screen.
 */
const HUSH = `uniform vec2 quiet, res;
float hush(){ float x = gl_FragCoord.x/res.x; return 1. - .8*max(quiet.x*(1. - smoothstep(.38, .56, x)), quiet.y*smoothstep(.44, .62, x)); }`;

const COMMON = `
float grid1(float x, float w){ float f = fwidth(x); float d = abs(fract(x - .5) - .5) ; float px = max(w, f); return (1. - smoothstep(px*.5, px*.5 + f, d)) * min(1., w / px) ; }
float line(float d, float w){ float f = fwidth(d); float px = max(w, f); return (1. - smoothstep(px*.5, px*.5 + f, abs(d))) * min(1., w / px); }
float span(float x, float lo, float hi){ float f = fwidth(x) + 1e-5; return smoothstep(lo - f*.5, lo + f*.5, x)*(1. - smoothstep(hi - f*.5, hi + f*.5, x)); }
/** Evenly spaced tick marks. They disappear when they crowd together in the distance. */
float ticks(float x, float w){ float f = fwidth(x); return line(fract(x) - .5, w)*(1. - smoothstep(.28, .6, f)); }
uniform vec4 band, band2; uniform vec3 bandC, band2C; uniform float bandS, band2S;
float n1(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); vec4 h = fract(sin(dot(i, vec2(12.9898, 78.233)) + vec4(0., 12.9898, 78.233, 91.2228)) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
// A painted band. x is the sideways offset from the center of the band, len is the length running
// from the front to the back and up the wall
vec3 paint(vec3 c, float x, float len, vec4 b, vec3 k, float show, vec3 bg){
  if (show <= 0.) return c; float s = x / b.w; float f = fwidth(s); float m = 1. - smoothstep(1. - f, 1. + f, abs(s)); if (len - x*.206 > show*17.) return c;
  float worn = n1(vec2(x*7., len*2.1))*.6 + n1(vec2(x*31., len*9.))*.4; k *= .95 + worn*.075; k *= 1. - .16*line(abs(s) - .92, .014);
  float hq = (len*.98 + x)*36., hf = fwidth(hq); float hz = mix(smoothstep(-hf*.8 - .02, hf*.8 + .02, sin(hq)), .5, smoothstep(1., 2.4, hf)); float strip = smoothstep(.945 - f, .945 + f, s); k = mix(k, mix(bandC*.0 + k, bg*.85, hz), strip);
  return mix(c, k, m); }
vec3 bands(vec3 c, float x, float y, float z, vec3 bg, float lean){ // y: height going up the wall (0 on the floor), z: depth on the floor
  float base = z + 2.4, len = 8. - base*.0 - max(0., base) + y; vec4 p = band, q = band2;
  c = paint(c, x - (p.x + p.z*base + p.y*y*lean), len, p, bandC, bandS, bg); return paint(c, x - (q.x + q.z*base + q.y*y*lean), len, q, band2C, band2S, bg); }
// An invisible jitter to remove banding in dark gradients
vec3 dither(vec3 c){ float h = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); return c + (h - .5)/255.; }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
${HUSH}`;

interface Page {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
}
interface Desk {
  w: number;
  h: number;
  depth: WebGLRenderbuffer;
  draft: Page;
  sum: Page;
}

export class Stage {
  private floor: Prog;
  private wall: Prog;
  private type: Prog;
  private lines: Prog;
  private bg: Prog;
  private blob: Prog;
  private veil: Prog;
  private vaoFloor: WebGLVertexArrayObject;
  private vaoWall: WebGLVertexArrayObject;
  private vaoType: WebGLVertexArrayObject;
  private vaoLine: WebGLVertexArrayObject;
  private vaoFull: WebGLVertexArrayObject;
  private vaoBlob: WebGLVertexArrayObject;
  private lineCount = 0;
  /**
   * The shapes of the lettering have arrived. Do not hide the name in the text before this.
   */
  lettered = false;
  private counts = { wall: 0 };
  signs: Sign[] = [];
  /**
   * The strength (left, right) of weakening the lines under the text.
   */
  quiet: readonly [number, number] = [0, 0];
  /** A shock ring spreading over the floor: center x, z, radius and strength. */ pulse: readonly [
    number,
    number,
    number,
    number,
  ] = [0, 0, 0, 0];

  constructor(
    private gl: WebGL2RenderingContext,
    onletters: () => void,
  ) {
    this.bg = program(
      gl,
      `in vec2 a; out vec2 v; void main(){ v = a; gl_Position = vec4(a, .9999, 1.); }`,
      `in vec2 v; out vec4 o; uniform vec3 bg; void main(){ o = vec4(bg, 1.); }`,
      ["a"],
    );
    this.floor = program(
      gl,
      VS_WORLD,
      `${COMMON}
      in vec3 w; out vec4 o; uniform vec3 bg, lit, ln, pool; uniform float gain, grd, ring, t; uniform vec3 eye; uniform vec4 pulse; uniform vec2 dial;
      void main(){
        vec2 p = w.xz; float r = length(p - pool.xy); float L = exp(-r*r/(pool.z*pool.z)) * gain;
        float fog = exp(-max(0., length(w - eye) - 2.2) * .34);
        vec3 c = mix(bg, lit, L);
        float minor = max(grid1(p.x*4., .02), grid1(p.y*4., .02));
        float major = max(grid1(p.x, .008), grid1(p.y, .008));
        vec2 g = abs(fract(p - .5) - .5); vec2 gf = fwidth(p) + 1e-5; float gm = max(gf.x, gf.y), thin = min(g.x, g.y), wide = max(g.x, g.y); float cross_ = (1. - smoothstep(.004, .004 + gm, thin))*(1. - smoothstep(.05 - gm*.5, .05 + gm*.5, wide))*min(1., .012/gm);
        float k = minor*.055 + major*.16 + cross_*.5;
        // Tick marks around the standing position
        vec2 q = p - dial; float a = atan(q.y, q.x), rr = length(q);
        float tick = ticks(a*36./3.14159265, .05) * span(rr, .86, .90);
        float tickL = ticks(a*6./3.14159265, .012) * span(rr, .86, .96);
        float circ = line(rr - .84, .004) + line(rr - 1.12, .003)*.6 + (line(rr - .5, .003))*.5;
        float arc = line(rr - 1.0, .016) * step(.0, sin(a*2. + t*.25)) * .9;
        k += (tick + tickL + circ + arc) * ring * .55;
        // Shows on the ring which direction the camera is in now
        vec2 e = normalize(eye.xz - dial), s = q/max(rr, 1e-3); float off = acos(clamp(dot(e, s), -1., 1.));
        float mark = (1. - smoothstep(.028, .028 + fwidth(off), off + max(0., rr - 1.03)*.55)) * span(rr, 1.03, 1.1) * ring;
        // Shock ring (center x, z, radius, strength)
        float pd = length(p - pulse.xy) - pulse.z; k += (line(pd, .05) + .4*exp(-abs(pd)*6.)) * pulse.w;
        c = mix(c, ln, clamp(k*grd*hush(), 0., 1.) * mix(.45, 1., min(1., L*1.4)));
        vec3 c0 = c; c = bands(c, p.x, 0., p.y, bg, 1.); float on = step(.004, distance(c, c0)); c *= mix(1., .55 + .45*hush(), on); fog = mix(fog, 1., .75*on); c = mix(c, bandC, mark*hush()); c *= .97 + .05*n1(p*3.1) + .02*n1(p*17.);
        o = vec4(dither(mix(bg, c, fog)), 1.);
      }`,
      ["a"],
    );
    this.wall = program(
      gl,
      VS_WORLD,
      `${COMMON}
      in vec3 w; out vec4 o; uniform vec3 bg, lit, ln, pool; uniform float gain, grd, fogK, bolts, tubes; uniform vec2 lamp; uniform vec3 eye;
      void main(){
        float hs = hush();
        bool side = abs(w.x) > 5.99; vec2 p = side ? w.zy : w.xy;
        float r = length((p - vec2(side ? 0. : pool.x*1.1, 1.15)) * vec2(.8, 1.)); float L = exp(-r*r/(pool.z*pool.z*1.9)) * gain * (side ? .25 : 1.);
        // Vertical light tubes: three on each side wall and two on the front wall. They also light
        // the surrounding wall
        float tube = 0., glow = 0.; bool front = !side && w.z > 0.;
        if (side || front) for (int i = 0; i < 3; i++) { float q = side ? w.z - (-.3 + float(i)*2.2) : w.x - (-3.4 + float(i)*6.8); float up = smoothstep(.34, .36, w.y)*(1. - smoothstep(3.1, 3.12, w.y)); tube += (line(q, .034) + line(abs(q) - .06, .006)*.35)*up; glow += exp(-abs(q)*1.9)*smoothstep(-.4, .9, w.y)*(1. - smoothstep(2.6, 4.4, w.y)); }
        tube *= tubes * hs;
        // The position of the one tube on the back wall is decided for each shot
        if (!side && !front && lamp.y > 0.) { float q = w.x - lamp.x; tube += (line(q, .034) + line(abs(q) - .06, .006)*.35)*smoothstep(.34, .36, w.y)*(1. - smoothstep(3.1, 3.12, w.y))*lamp.y; glow += exp(-abs(q)*2.4)*smoothstep(-.4, .9, w.y)*(1. - smoothstep(2.6, 4.4, w.y))*lamp.y*.8; }
        L += glow*.55*gain;
        vec3 c = mix(bg, lit, min(1.5, L * .95));
        float k = grid1(p.x*2., .012)*.12 + grid1(p.x*.5, .006)*.22 + grid1((p.y - .0)*.5, .005)*.16;
        // Tick marks along the bottom edge of the wall
        k += ticks(p.x*10., .07) * span(p.y, -1., .035) * .35 + line(p.y - .055, .004)*.4;
        c = mix(c, ln, clamp(k*grd*hs, 0., 1.) * mix(.35, 1., min(1., L*1.3)));
        // Seams between the wall panels, and the slight difference in color from panel to panel
        vec2 cell = floor(vec2(p.x, p.y*.5)); c *= .965 + .05*hash(cell + 3.7) + .03*n1(p*2.3); vec2 bp = abs(fract(vec2(p.x, p.y*.5)) - .5); float bolt = 1. - smoothstep(.010, .014, length((fract(vec2(p.x, p.y*.5) + .5) - .5 - vec2(.045, .02)*sign(fract(vec2(p.x, p.y*.5) + .5) - .5))*vec2(1., 2.))); c = mix(c, ln, bolt*bolts*.22*grd*hs*min(1., L*1.6));
        vec3 c0 = c; if (!side) c = bands(c, p.x, p.y, w.z, bg, w.z > 0. ? -1. : 1.); float on = step(.004, distance(c, c0)); c *= mix(1., .35 + .65*hs, on);
        float fog = mix(exp(-max(0., length(w - eye) - 3.2) * .16 * fogK), 1., .75*on);
        // Darken toward the top
        c = mix(c, bg, smoothstep(2.1, 4.6, w.y)*.7*(1. - .75*on));
        c = mix(bg, c, fog); c = mix(c, ln, min(1., tube)*.82*min(1., gain));
        o = vec4(dither(c), 1.);
      }`,
      ["a"],
    );
    this.type = program(
      gl,
      `
      in vec2 a; uniform mat4 vp; uniform vec3 o0, rx, uy; uniform vec4 box; out vec2 q; out vec2 m; out vec3 w;
      void main(){ m = a; q = (a - box.xy) / (box.zw - box.xy); w = o0 + rx*a.x + uy*a.y; gl_Position = vp * vec4(w, 1.); }`,
      `${COMMON}
      in vec2 q; in vec2 m; in vec3 w; out vec4 o; uniform vec3 color, bg; uniform float alpha, hatch, show, calm; uniform vec3 eye;
      void main(){
        float e = q.x + (q.y - .5)*.06; if (e > show*1.12 - .06) discard;
        float k = 1.;
        if (hatch > 0.) { float x = (m.x + m.y) * hatch; float f = fwidth(x); float d = abs(fract(x) - .5); k = mix(smoothstep(.25 - f, .25 + f, d), .5, clamp(f*1.4 - .25, 0., 1.)); k = mix(.0, 1., k); }
        float lead = smoothstep(.0, .05, show*1.12 - .06 - e);
        float fog = exp(-max(0., length(w - eye) - 4.) * .15);
        float al = alpha * k * (calm > 0. ? mix(1., fog, calm) * hush() : 1.); o = vec4(mix(color, vec3(1.), (1. - lead)*.5) * al, al);
      }`,
      ["a"],
    );
    this.lines = program(
      gl,
      `
      in float c; in vec3 p0; in vec3 p1; in vec4 col; in float wd; uniform mat4 vp; uniform vec2 px; uniform float show; out vec4 v; out float side;
      void main(){
        vec3 e = mix(p0, p1, show); vec4 A = vp*vec4(p0,1.), B = vp*vec4(e,1.);
        // Lines that go behind the camera are cut off in front of it
        float n = .06; if (A.w < n && B.w < n) { gl_Position = vec4(2.,2.,2.,1.); return; }
        if (A.w < n) A = mix(A, B, (n - A.w)/(B.w - A.w)); if (B.w < n) B = mix(B, A, (n - B.w)/(A.w - B.w));
        vec2 a = A.xy/A.w, b = B.xy/B.w; vec2 d = (b - a)*px; float L = max(length(d), 1e-4); vec2 nrm = vec2(-d.y, d.x)/L;
        float id = c; vec4 P = (id < 2.) ? A : B; side = mod(id, 2.)*2. - 1.;
        P.xy += nrm*side*(wd*.5 + .75)/px*2.*P.w*.5*2.; gl_Position = P; v = col; side *= (wd*.5 + .75);
      }`,
      `in vec4 v; in float side; out vec4 o; uniform float alpha; ${HUSH}
      void main(){ float a = v.a*alpha*hush()*clamp(1.25 - abs(side) , 0., 1.); o = vec4(v.rgb*a, a); }`,
      ["c", "p0", "p1", "col", "wd"],
    );
    this.blob = program(
      gl,
      `in vec2 a; uniform mat4 vp; uniform vec4 s; out vec2 v; void main(){ v = a; gl_Position = vp*vec4(s.x + a.x*s.z, .002, s.y + a.y*s.w, 1.); }`,
      `in vec2 v; out vec4 o; uniform float alpha; void main(){ float r = dot(v,v); float a = alpha*pow(max(0., 1. - r), 1.8); o = vec4(0.,0.,0.,a); }`,
      ["a"],
    );

    this.veil = program(
      gl,
      "in vec2 a; out vec2 v; void main(){ v = a*.5 + .5; gl_Position = vec4(a, 0., 1.); }",
      `in vec2 v; out vec4 o; uniform vec2 quiet; uniform vec3 bg;
      void main(){ float a = .72*max(quiet.x*(1. - smoothstep(.12, .56, v.x)), quiet.y*smoothstep(.44, .88, v.x)); o = vec4(bg*.8*a, a); }`,
      ["a"],
    );

    const buf = (
      data: number[],
      attrs: number[][],
      stride: number,
      div = 0,
    ) => {
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      for (const [loc, n, off] of attrs) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride * 4, off * 4);
        if (div) gl.vertexAttribDivisor(loc, div);
      }
      return vao;
    };
    const quad = (a: V3, b: V3, c: V3, d: V3) => [
      ...a,
      ...b,
      ...c,
      ...a,
      ...c,
      ...d,
    ];
    const F = 14,
      W = 6,
      H = 8,
      Z = -2.4,
      ZF = 5.2,
      /**
       * The side walls continue past the back wall, because going full circle around a person
       * standing near the back wall takes the camera behind it.
       */
      ZB = -9;
    this.vaoFloor = buf(
      quad([-F, 0, F], [F, 0, F], [F, 0, -F], [-F, 0, -F]),
      [[0, 3, 0]],
      3,
    );
    const walls = [
      ...quad([-W, 0, Z], [W, 0, Z], [W, H, Z], [-W, H, Z]),
      ...quad([-W, 0, ZF], [-W, 0, ZB], [-W, H, ZB], [-W, H, ZF]),
      ...quad([W, 0, ZB], [W, 0, ZF], [W, H, ZF], [W, H, ZB]),
      ...quad([W, 0, ZF], [-W, 0, ZF], [-W, H, ZF], [W, H, ZF]),
    ];
    this.counts.wall = walls.length / 3;
    this.vaoWall = buf(walls, [[0, 3, 0]], 3);
    this.vaoFull = buf([-1, -1, 3, -1, -1, 3], [[0, 2, 0]], 2);
    this.vaoBlob = buf(
      [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1],
      [[0, 2, 0]],
      2,
    );

    // Lines: ceiling rails, posts, frames
    const L: number[] = [];
    const ln = (a: V3, b: V3, c: V3, al: number, w = 1) => {
      for (const id of [0, 1, 2, 2, 1, 3]) L.push(id, ...a, ...b, ...c, al, w);
    };
    for (const x of [-3.2, -1.6, 1.6, 3.2]) {
      ln([x, 3.3, Z], [x, 3.3, 4], IVORY, 0.16);
      ln([x + 0.08, 3.3, Z], [x + 0.08, 3.3, 4], IVORY, 0.1);
    }
    for (const z of [-1.6, 0, 1.6]) {
      ln([-4, 3.36, z], [4, 3.36, z], IVORY, 0.12);
    }
    for (const [x, z] of [
      [-1.5, -1.5],
      [1.5, -1.5],
      [-1.5, 1.5],
      [1.5, 1.5],
    ] as const) {
      ln([x, 0, z], [x, 3.3, z], IVORY, 0.1);
      for (let h = 0.25; h < 3.2; h += 0.25)
        ln(
          [x - 0.03, h, z],
          [x + (Math.round(h * 4) % 4 ? 0.0 : 0.05), h, z],
          IVORY,
          0.22,
        );
    }
    this.lineCount = L.length / 12;
    this.vaoLine = buf(
      L,
      [
        [0, 1, 0],
        [1, 3, 1],
        [2, 3, 4],
        [3, 4, 7],
        [4, 1, 11],
      ],
      12,
    );

    this.vaoType = gl.createVertexArray()!;
    gl.bindVertexArray(this.vaoType); // Unless it is bound once, isVertexArray returns false
    const take = (left: number) =>
      void fetch(stageAsset("type.bin"))
        .then((r) =>
          r.ok
            ? r.arrayBuffer()
            : Promise.reject(new Error(`type.bin: ${r.status}`)),
        )
        .then((b) => inflate(new Uint8Array(b)))
        .then((b) => {
          // If the GPU was recreated while waiting, this stage is no longer in use
          if (!gl.isVertexArray(this.vaoType)) return;
          gl.bindVertexArray(this.vaoType);
          const vb = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, vb);
          gl.bufferData(gl.ARRAY_BUFFER, b, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 2, gl.SHORT, false, 0, 0);
          this.lettered = true;
          onletters();
        })
        .catch(() => {
          // Until it arrives, the stage lacks only the lettering on the walls. Wait a little and
          // fetch it again a few times
          if (left) setTimeout(() => take(left - 1), 8000);
        });
    take(5);
  }

  /**
   * The draft sheets for making motion blur and the sheets they are added up on. [full size, half]
   */
  private desks: Desk[] = [];
  private copy?: Prog;
  private deep?: boolean;
  /**
   * Draws n images and averages them. In frames where the camera moves, the background gets as much
   * motion blur as the rendered person.
   * For frames with heavy blur (fine is false), detail cannot be seen, so they are drawn at half
   * resolution.
   */
  smear(
    n: number,
    W: number,
    H: number,
    fine: boolean,
    paint: (k: number, w: number, h: number) => void,
  ) {
    const gl = this.gl,
      w = Math.max(2, fine ? W : W >> 1),
      h = Math.max(2, fine ? H : H >> 1),
      { draft, sum } = this.desk(fine ? 0 : 1, w, h);
    this.copy ??= program(
      gl,
      "in vec2 a; out vec2 v; void main(){ v = a*.5 + .5; gl_Position = vec4(a, 0., 1.); }",
      "in vec2 v; out vec4 o; uniform sampler2D t; uniform float alpha; void main(){ o = vec4(texture(t, v).rgb, alpha); }",
      ["a"],
    );
    const lay = (tex: WebGLTexture, alpha: number) => {
      gl.useProgram(this.copy!.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(this.copy!.u.t, 0);
      gl.uniform1f(this.copy!.u.alpha, alpha);
      gl.bindVertexArray(this.vaoFull);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    gl.viewport(0, 0, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sum.fbo);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (let k = 0; k < n; k++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, draft.fbo);
      paint(k, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sum.fbo);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      lay(draft.tex, 1 / n);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.disable(gl.BLEND);
    lay(sum.tex, 1);
  }
  /**
   * A summing sheet stalls for tens of milliseconds the first time it is used. So that the first
   * move does not stutter, use each once before the curtain rises.
   */
  warm(W: number, H: number, paint: (k: number, w: number, h: number) => void) {
    for (const fine of [false, true]) this.smear(1, W, H, fine, paint);
  }
  private desk(at: 0 | 1, w: number, h: number): Desk {
    const gl = this.gl;
    // Adding up in 8 bits accumulates rounding errors and muddies smooth gradients
    this.deep ??= !!(
      gl.getExtension("EXT_color_buffer_float") ??
      gl.getExtension("EXT_color_buffer_half_float")
    );
    this.desks[at] ??= {
      w: 0,
      h: 0,
      depth: gl.createRenderbuffer()!,
      draft: { fbo: gl.createFramebuffer()!, tex: gl.createTexture()! },
      sum: { fbo: gl.createFramebuffer()!, tex: gl.createTexture()! },
    };
    const d = this.desks[at];
    if (d.w === w && d.h === h) return d;
    Object.assign(d, { w, h });
    gl.activeTexture(gl.TEXTURE0);
    const deep: [Page, number, number] = this.deep
      ? [d.sum, gl.RGBA16F, gl.HALF_FLOAT]
      : [d.sum, gl.RGB10_A2, gl.UNSIGNED_INT_2_10_10_10_REV];
    for (const [page, inner, type] of [
      [d.draft, gl.RGBA8, gl.UNSIGNED_BYTE] as [Page, number, number],
      deep,
    ]) {
      gl.bindTexture(gl.TEXTURE_2D, page.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, gl.RGBA, type, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, page.fbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        page.tex,
        0,
      );
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, d.draft.fbo);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.RENDERBUFFER,
      d.depth,
    );
    return d;
  }

  draw(
    vp: M4,
    eye: V3,
    look: Look,
    t: number,
    w: number,
    h: number,
    lineShow: number,
    feet: readonly (readonly [number, number, number, number])[],
  ) {
    const gl = this.gl;
    const set3 = (p: Prog, n: string, v: V3) => gl.uniform3f(p.u[n], ...v);
    const hush = (p: Prog) => {
      gl.uniform2f(p.u.quiet, ...this.quiet);
      gl.uniform2f(p.u.res, w, h);
    };
    // Clear the depth every time. Drawing twice within one screen update makes it fight with the
    // previous depth, leaving speckled holes in the walls
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.useProgram(this.bg.p);
    set3(this.bg, "bg", look.bg);
    gl.bindVertexArray(this.vaoFull);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    for (const [p, vao, n] of [
      [this.wall, this.vaoWall, this.counts.wall],
      [this.floor, this.vaoFloor, 6],
    ] as const) {
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u.vp, false, vp);
      set3(p, "bg", look.bg);
      set3(p, "lit", look.lit);
      set3(p, "ln", look.line);
      set3(p, "pool", look.pool);
      set3(p, "eye", eye);
      gl.uniform4f(p.u.band, ...look.band);
      set3(p, "bandC", look.bandColor);
      gl.uniform1f(p.u.bandS, look.bandShow);
      gl.uniform4f(p.u.band2, ...look.band2);
      set3(p, "band2C", look.band2Color);
      gl.uniform1f(p.u.band2S, look.band2Show);
      gl.uniform1f(p.u.gain, look.poolGain);
      gl.uniform1f(p.u.grd, look.grid);
      if (p.u.fogK) {
        gl.uniform1f(p.u.fogK, look.fog);
        gl.uniform1f(p.u.bolts, look.bolts);
        gl.uniform1f(p.u.tubes, look.tubes);
        gl.uniform2f(p.u.lamp, ...look.lamp);
      }
      if (p.u.ring) gl.uniform1f(p.u.ring, look.ring);
      if (p.u.dial) gl.uniform2f(p.u.dial, ...look.dial);
      hush(p);
      if (p.u.pulse) gl.uniform4f(p.u.pulse, ...this.pulse);
      if (p.u.t) gl.uniform1f(p.u.t, t);
      gl.bindVertexArray(vao);
      // The walls are visible only from inside the room. They do not stand in the way of a camera
      // that has gone behind them
      if (p === this.wall) gl.enable(gl.CULL_FACE);
      else gl.disable(gl.CULL_FACE);
      gl.drawArrays(gl.TRIANGLES, 0, n);
    }
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    const letters = (flat: boolean) => {
      if (!this.lettered) return;
      const p = this.type;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u.vp, false, vp);
      set3(p, "eye", eye);
      hush(p);
      gl.bindVertexArray(this.vaoType);
      const k = typeIndex.scale;
      for (const s of this.signs) {
        if (s.show <= 0 || s.alpha <= 0 || !!s.flat !== flat) continue;
        const e = typeIndex.signs[s.key];
        const r = norm(s.r),
          u = norm(s.u);
        // Not visible from behind. Drawing it would leave mirror-reversed lettering floating in the
        // air
        if (!s.flat && dot(cross(r, u), sub(eye, s.o)) <= 0) continue;
        const cx = s.center === false ? 0 : (e.x0 + e.x1) / 2;
        const o: V3 = [
          s.o[0] - r[0] * cx * s.size,
          s.o[1] - r[1] * cx * s.size,
          s.o[2] - r[2] * cx * s.size,
        ];
        gl.uniform3f(p.u.o0, ...o);
        gl.uniform3f(
          p.u.rx,
          r[0] * s.size * k,
          r[1] * s.size * k,
          r[2] * s.size * k,
        );
        gl.uniform3f(
          p.u.uy,
          u[0] * s.size * k,
          u[1] * s.size * k,
          u[2] * s.size * k,
        );
        gl.uniform4f(p.u.box, e.x0 / k, e.y0 / k, e.x1 / k, e.y1 / k);
        gl.uniform1f(p.u.alpha, s.alpha);
        gl.uniform1f(p.u.show, s.show);
        gl.uniform1f(p.u.hatch, (s.hatch ?? 0) * k);
        // Lettering on a band is hazed only as much as the band
        gl.uniform1f(p.u.calm, s.flat ? 0 : s.onBand ? 0.25 : 1);
        if (s.flat) gl.disable(gl.DEPTH_TEST);
        else gl.enable(gl.DEPTH_TEST);
        set3(p, "color", s.color);
        gl.drawArrays(gl.TRIANGLES, e.start, e.count);
        if (e.dots) {
          set3(p, "color", s.dot ?? s.color);
          if (s.dot) gl.uniform1f(p.u.hatch, 0);
          gl.drawArrays(gl.TRIANGLES, e.start + e.count, e.dots);
        }
      }
    };
    letters(false);
    gl.enable(gl.DEPTH_TEST);
    {
      const p = this.lines;
      gl.useProgram(p.p);
      hush(p);
      gl.uniformMatrix4fv(p.u.vp, false, vp);
      gl.uniform2f(p.u.px, w, h);
      gl.uniform1f(p.u.show, lineShow);
      gl.uniform1f(p.u.alpha, 1);
      gl.bindVertexArray(this.vaoLine);
      gl.drawArrays(gl.TRIANGLES, 0, this.lineCount);
    }
    {
      const p = this.blob;
      gl.useProgram(p.p);
      gl.uniformMatrix4fv(p.u.vp, false, vp);
      gl.bindVertexArray(this.vaoBlob);
      for (const f of feet) {
        gl.uniform4f(p.u.s, f[0], f[1], f[2], f[2] * 0.72);
        gl.uniform1f(p.u.alpha, f[3]);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    }
    gl.disable(gl.DEPTH_TEST);
    // Darken the side with the text. The name and the person are drawn after this, so they are not
    // darkened
    {
      const p = this.veil;
      gl.useProgram(p.p);
      gl.uniform2f(p.u.quiet, ...this.quiet);
      set3(p, "bg", look.bg);
      gl.bindVertexArray(this.vaoFull);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    letters(true);
    gl.disable(gl.DEPTH_TEST);
  }
}
