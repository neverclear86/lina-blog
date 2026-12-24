// The shadow of the person. Only the opacity of the person, drawn small, is blurred, shifted, and
// dropped onto the wall, bands and name behind.
import { type Prog, program } from "./core";

/** The reduction ratio. */
const DIV = 4;
const FULL =
  "in vec2 a; out vec2 v; void main(){ v = a*.5 + .5; gl_Position = vec4(a, 0., 1.); }";

export class Shadow {
  private blur: Prog;
  private cast: Prog;
  private vao: WebGLVertexArrayObject;
  private pages: { fbo: WebGLFramebuffer; tex: WebGLTexture }[];
  private w = 0;
  private h = 0;
  constructor(private gl: WebGL2RenderingContext) {
    this.blur = program(
      gl,
      FULL,
      // Blurs smoothly, split into vertical and horizontal. d is the width of one step
      `in vec2 v; out vec4 o; uniform sampler2D t; uniform vec2 d;
      void main(){ float s = 0., n = 0.; for (int i = -6; i <= 6; i++) { float w = exp(-float(i*i)/14.); s += texture(t, v + d*float(i)).a*w; n += w; } o = vec4(0., 0., 0., s/n); }`,
      ["a"],
    );
    this.cast = program(
      gl,
      FULL,
      // At the feet the shadow stays attached to the feet, and higher up it separates toward the
      // wall behind. Shifting it uniformly would make the person look raised off the floor. While
      // floating in the air (air is 1), it separates even at the feet
      "in vec2 v; out vec4 o; uniform sampler2D t; uniform vec2 off; uniform float alpha, foot, air; void main(){ o = vec4(0., 0., 0., texture(t, v - off*mix(smoothstep(0., 1., (v.y - foot)/.6), 1., air)).a*alpha); }",
      ["a"],
    );
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.pages = [0, 1].map(() => ({
      fbo: gl.createFramebuffer()!,
      tex: gl.createTexture()!,
    }));
  }

  /**
   * Has paint draw the person and drops their shadow onto the screen. foot is the height at which
   * the feet touch the floor (the bottom of the screen is 0, the top is 1), and air is how much
   * they are floating.
   * If fresh is false, the shadow made before is used as is.
   */
  draw(
    W: number,
    H: number,
    alpha: number,
    foot: number,
    air: number,
    fresh: boolean,
    paint: () => void,
  ) {
    if (alpha <= 0) return;
    const gl = this.gl,
      w = Math.max(2, Math.round(W / DIV)),
      h = Math.max(2, Math.round(H / DIV));
    gl.activeTexture(gl.TEXTURE0);
    if (fresh || w !== this.w || h !== this.h) this.make(w, h, paint);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.useProgram(this.cast.p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1i(this.cast.u.t, 0);
    // The light comes from the upper left. The shift is a ratio of the screen height
    const far = 1 + air * 2;
    gl.uniform2f(this.cast.u.off, (0.038 * far * H) / W, -0.03 * far);
    gl.uniform1f(this.cast.u.alpha, alpha);
    gl.uniform1f(this.cast.u.foot, foot);
    gl.uniform1f(this.cast.u.air, air);
    this.fill(this.pages[0].tex);
  }
  private make(w: number, h: number, paint: () => void) {
    const gl = this.gl,
      [a, b] = this.pages;
    if (w !== this.w || h !== this.h) {
      this.w = w;
      this.h = h;
      for (const p of this.pages) {
        gl.bindTexture(gl.TEXTURE_2D, p.tex);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA8,
          w,
          h,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          null,
        );
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, p.fbo);
        gl.framebufferTexture2D(
          gl.FRAMEBUFFER,
          gl.COLOR_ATTACHMENT0,
          gl.TEXTURE_2D,
          p.tex,
          0,
        );
      }
    }
    gl.viewport(0, 0, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, a.fbo);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    paint();
    gl.disable(gl.BLEND);
    gl.useProgram(this.blur.p);
    gl.uniform1i(this.blur.u.t, 0);
    const step = (0.0245 * h) / 6;
    gl.bindFramebuffer(gl.FRAMEBUFFER, b.fbo);
    gl.uniform2f(this.blur.u.d, step / w, 0);
    this.fill(a.tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, a.fbo);
    gl.uniform2f(this.blur.u.d, 0, step / h);
    this.fill(b.tex);
  }
  private fill(tex: WebGLTexture) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
