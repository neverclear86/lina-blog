// The board of the person. A picture with color on the left and alpha on the right is pasted on a
// rectangle given in the screen coordinates of the render.
import { type Comp, type Prog, program } from "./core";

export class Figure {
  private p: Prog;
  private vao: WebGLVertexArrayObject;
  /** The current frame, and the last frame of the previous film. */
  private tex: WebGLTexture;
  private old: WebGLTexture;
  /** The size of the color side only of each. */ private size = [0, 0];
  private oldSize = [0, 0];
  /**
   * A distortion that makes a stopped film look like it is breathing (the upward stretch and the
   * sideways sway, as ratios of the picture's height and width).
   */
  warp: [number, number] = [0, 0];
  /**
   * While floating in the air: the center of the tilt (x, y), the amount raised (half the screen
   * height is 1) and the tilt (radians).
   */
  hover: readonly [number, number, number, number] = [0, 0, 0, 0];
  constructor(private gl: WebGL2RenderingContext) {
    this.p = program(
      gl,
      `
      in vec2 a; uniform vec4 rect, hover; uniform vec3 comp; uniform float aspect; out vec2 v;
      void main(){ vec2 q = mix(rect.xy, rect.zw, a); float c = cos(hover.w), s = sin(hover.w); q = hover.xy + mat2(c, s, -s, c)*(q - hover.xy) + vec2(0., hover.z); v = vec2(a.x, 1. - a.y); gl_Position = vec4((q.x*comp.x + comp.y)/aspect, q.y*comp.x + comp.z, 0., 1.); }`,
      `
      in vec2 v; out vec4 o; uniform sampler2D t; uniform float alpha, gain, sharp, foot; uniform vec2 px, warp;
      vec4 at(vec2 q){
        // Leave out the half pixel at each edge, so that color and alpha do not mix across their
        // boundary
        q.x = clamp(q.x, px.x, 1. - px.x);
        return vec4(texture(t, vec2(q.x*.5, q.y)).rgb, texture(t, vec2(q.x*.5 + .5, q.y)).r);
      }
      void main(){
        // The feet do not move; the higher up, the larger the movement
        float up = 1. - v.y;
        vec2 v = v + vec2(warp.y*up*up, warp.x*smoothstep(.15, .75, up));
        vec4 c = at(v);
        // Tighten the outline by as much as the picture is shown stretched. It never goes beyond
        // the range of the surrounding brightness, so no fringe appears
        if (sharp > 0.) {
          vec4 n = at(v - vec2(0., px.y)), s = at(v + vec2(0., px.y)), w = at(v - vec2(px.x, 0.)), e = at(v + vec2(px.x, 0.));
          c = clamp(c + (c - (n + s + w + e)*.25)*sharp, min(c, min(min(n, s), min(w, e))), max(c, max(max(n, s), max(w, e))));
        }
        float a = clamp((c.a - .012)/.976, 0., 1.);
        // A kept picture ends where the window ended. While the camera moves on, that straight cut
        // would come into sight
        float end = foot > 0. ? smoothstep(0., foot, 1. - v.y) : 1.;
        o = vec4(min(c.rgb, vec3(a))*gain, a)*alpha*end;
      }`,
      ["a"],
    );
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.tex = this.sheet();
    this.old = this.sheet();
  }
  private sheet() {
    const gl = this.gl,
      tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    return tex;
  }
  /** Keeps the current frame and moves on to the next film. */
  keep() {
    [this.tex, this.old] = [this.old, this.tex];
    this.oldSize = this.size;
    this.size = [0, 0];
  }
  /** Receives a frame with color and alpha side by side. */
  upload(f: VideoFrame) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, f);
    this.size = [f.displayWidth / 2, f.displayHeight];
  }
  draw(
    rect: readonly number[],
    comp: Comp,
    aspect: number,
    alpha: number,
    gain = 1,
    old = false,
  ) {
    const [w, h] = old ? this.oldSize : this.size;
    if (!h || alpha <= 0) return;
    const gl = this.gl,
      /** How many screen pixels one pixel of the film spreads over. */ grow =
        ((rect[3] - rect[1]) * comp.s * gl.drawingBufferHeight) / 2 / h;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.p.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, old ? this.old : this.tex);
    gl.uniform1i(this.p.u.t, 0);
    gl.uniform4f(this.p.u.rect, rect[0], rect[1], rect[2], rect[3]);
    gl.uniform3f(this.p.u.comp, comp.s, comp.ox, comp.oy);
    gl.uniform4f(this.p.u.hover, ...this.hover);
    gl.uniform1f(this.p.u.aspect, aspect);
    gl.uniform1f(this.p.u.alpha, alpha);
    gl.uniform1f(this.p.u.gain, gain);
    gl.uniform1f(this.p.u.foot, old ? 0.1 : 0);
    gl.uniform1f(
      this.p.u.sharp,
      Math.max(0, Math.min(1.1, (grow - 0.8) * 1.1)),
    );
    gl.uniform2f(this.p.u.px, 1 / w, 1 / h);
    gl.uniform2f(this.p.u.warp, ...this.warp);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}
