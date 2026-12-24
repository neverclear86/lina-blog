// The secretary's window: a small canvas animating only Mia's upper body.

import { type Prog, program } from "../gl/core";
import { Rig, RigRenderer } from "../gl/rig";
import { Life, lids, Mouth } from "../life";
import type { Face } from "../lines";

export class MiaCam {
  private gl?: WebGL2RenderingContext;
  private rig?: Rig;
  private life = new Life("mia", 0.9);
  private last = 0;
  private cur = "base";
  private next = "base";
  private t = 0;
  private closing = 0;
  private nextBlink = 1.2;
  private mouth = new Mouth();
  private bg?: { p: Prog; vao: WebGLVertexArrayObject };
  /** Keep the body still (reduced-motion setting) */ calm = false;
  away = 0;
  private awayT = 1;
  look: [number, number] = [0.5, 0.2];

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
    if (!gl) return;
    this.gl = gl;
    this.build(gl);
    canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
    canvas.addEventListener("webglcontextrestored", () => {
      this.build(gl);
      void this.load().catch(() => {});
    });
  }
  private build(gl: WebGL2RenderingContext) {
    this.rig = new Rig(new RigRenderer(gl), "rigs/desk");
    const p = program(
      gl,
      "in vec2 a; out vec2 v; void main(){ v = a; gl_Position = vec4(a, 0., 1.); }",
      `in vec2 v; out vec4 o; uniform float t, away; float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.2)))*43758.5); }
      void main(){ vec3 c = mix(vec3(.05,.10,.19), vec3(.09,.30,.66), smoothstep(-1.2, 1.1, v.y + v.x*.35)); float g = step(.94, fract(v.x*5.)) + step(.94, fract(v.y*5.)); c += g*.05;
        // The room light stays on while she is away from her seat
        o = vec4(mix(c, c*.5 + vec3(.012,.018,.03) + h(floor(v*56.) + floor(t*8.))*.012, away), 1.); }`,
      ["a"],
    );
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.bg = { p, vao };
  }
  async load() {
    await this.rig?.load();
  }
  /** Change the expression. The switch happens during a blink, so no in-between face is seen */
  face(f: Face) {
    void this.rig?.face("mia", f);
    if (f !== this.next) {
      this.next = f;
      this.closing = 0.0001;
    }
  }
  /** The list of spans (seconds) during which the voice sounds */
  talk(spans: readonly (readonly [number, number])[]) {
    this.mouth.say(spans);
  }

  /** The first frame */
  first(now: number) {
    this.awayT = this.away;
    this.frame(now);
  }
  /** While stopped. Redraw just once, only when she has left or returned to her seat */
  hold(now: number) {
    if (this.awayT === this.away && !this.closing) return;
    this.awayT = this.away;
    this.closing = 0;
    this.nextBlink = 9;
    this.frame(now);
  }

  frame(now: number) {
    const gl = this.gl,
      rig = this.rig;
    if (!gl || !this.bg || gl.isContextLost()) return;
    const dt = Math.min(0.05, this.last ? now - this.last : 0.016);
    this.last = now;
    this.t += dt;
    this.awayT += (this.away - this.awayT) * (1 - Math.exp(-dt * 9));
    const w = this.canvas.width,
      h = this.canvas.height;
    this.life.gain = 1;
    if (this.calm) this.life.still(dt);
    else this.life.step(dt, this.look, 1);
    // Blink. The eyes close from 0 to 1, and the expression is swapped once they are fully shut
    this.nextBlink -= dt;
    if (this.nextBlink < 0 && this.closing <= 0) {
      this.closing = 0.0001;
      this.nextBlink = 2.4 + Math.random() * 3.4;
    }
    let shut = 0;
    if (this.closing > 0) {
      this.closing += dt;
      const c = this.closing;
      if (
        c > 0.085 &&
        this.cur !== this.next &&
        (this.next === "base" || rig?.hasFace("mia", this.next))
      )
        this.cur = this.next;
      shut =
        c < 0.07
          ? c / 0.07
          : c < 0.11
            ? 1
            : c < 0.24
              ? 1 - (c - 0.11) / 0.13
              : 0;
      if (c > 0.24) this.closing = 0;
    }
    const eyes = lids(shut),
      mouth = this.mouth.step(dt);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(this.bg.p.p);
    gl.uniform1f(this.bg.p.u.t, now);
    gl.uniform1f(this.bg.p.u.away, this.awayT);
    gl.bindVertexArray(this.bg.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (rig?.ready && this.awayT < 0.98) {
      rig.draw(
        // Move in close on the face so that the expression reads even in the small window
        { s: 2.25, ox: -0.13, oy: -0.53 - this.awayT * 4 },
        w / h,
        () => this.life.p,
        1,
        { mia: this.cur },
        { mia: [...eyes, ...mouth] },
      );
    }
  }
}
