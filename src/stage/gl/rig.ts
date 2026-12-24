// A "layered picture" that moves like Live2D. The picture of each part is pasted on a 2D mesh, and
// it is moved by adding up deformation data such as "turn the head right", "breathe in" and
// "blink", each in proportion to its current value.

import { stageAsset } from "../assets";
import { type Comp, type Prog, program } from "./core";
import { inflate, open } from "./pack";

export interface RigLayer {
  name: string;
  who: string;
  w: number;
  h: number;
  rect: [number, number, number, number];
  off: number;
  nv: number;
  ni: number;
  keys: string[];
  amp: number[];
}
export interface RigMeta {
  shot: string;
  cam: number[];
  pts: number[];
  full: number[];
  layers: RigLayer[];
  /**
   * Expressions of each person. layers are the parts whose picture changes with the expression;
   * patch is the "eyes only / mouth only" pictures laid over the face part, face.
   */
  variants?: Record<
    string,
    { names: string[]; layers: string[]; patch?: string[]; face?: string }
  >;
  /** [offset, length] within the data. */
  mesh: [number, number];
  img: Record<string, [number, number]>;
}
export type Params = Record<string, number>;
/** The current expression of each person. Without one, the plain face. */
export type Faces = Record<string, string | undefined>;
/** For each person, the pictures laid over the expression, and their opacity. */
export type Patches = Record<string, readonly (readonly [string, number])[]>;
const MAXP = 16,
  TW = 1024;

interface Gpu extends RigLayer {
  vao: WebGLVertexArrayObject;
  tex: WebGLTexture;
  disp: WebGLTexture;
  bufs: WebGLBuffer[];
}

/** Cuts out the part at the [offset, length] written in the header. */
const part = (
  b: Uint8Array<ArrayBuffer>,
  [o, len]: readonly [number, number],
) => b.subarray(o, o + len);
const picture = (b: Uint8Array<ArrayBuffer>) =>
  createImageBitmap(new Blob([b], { type: "image/webp" }), {
    premultiplyAlpha: "premultiply",
    colorSpaceConversion: "none",
  });

/**
 * Restores mesh data that is stored as differences from the previous value, which compresses
 * better.
 */
function thicken(b: ArrayBuffer, layers: readonly RigLayer[]) {
  const u8 = new Uint8Array(b);
  for (const l of layers) {
    const pos = new Uint16Array(b, l.off, l.nv * 2),
      idx = new Uint16Array(b, l.off + l.nv * 4, l.ni);
    for (let i = 2; i < pos.length; i++) pos[i] += pos[i - 2];
    for (let i = 6; i < idx.length; i++) idx[i] += idx[i - 6];
    let o = l.off + l.nv * 4 + (l.ni + (l.ni & 1)) * 2;
    for (let k = 0; k < l.keys.length; k++, o += l.nv * 2)
      for (let i = 2; i < l.nv * 2; i++) u8[o + i] += u8[o + i - 2];
  }
  return b;
}

export class RigRenderer {
  readonly p: Prog;
  constructor(readonly gl: WebGL2RenderingContext) {
    this.p = program(
      gl,
      `
      precision highp sampler2D;
      in vec2 a; uniform vec4 rect, hover; uniform vec3 comp; uniform float aspect; uniform sampler2D disp; uniform float w[${MAXP}]; uniform int n; uniform int rows; out vec2 v;
      void main(){
        vec2 q = mix(rect.xy, rect.zw, a); ivec2 id = ivec2(gl_VertexID % ${TW}, gl_VertexID / ${TW});
        for (int i = 0; i < n; i++) q += texelFetch(disp, ivec2(id.x, id.y + i*rows), 0).xy * w[i];
        float c = cos(hover.w), s = sin(hover.w); q = hover.xy + mat2(c, s, -s, c)*(q - hover.xy) + vec2(0., hover.z);
        v = vec2(a.x, 1. - a.y); gl_Position = vec4((q.x*comp.x + comp.y)/aspect, q.y*comp.x + comp.z, 0., 1.);
      }`,
      `
      in vec2 v; out vec4 o; uniform sampler2D t; uniform float alpha; uniform int glass;
      vec3 dec(vec3 c){ return mix(c/12.92, pow((c + .055)/1.055, vec3(2.4)), step(.04045, c)); }
      vec3 enc(vec3 c){ return mix(c*12.92, 1.055*pow(max(c, 1e-6), vec3(1./2.4)) - .055, step(.0031308, c)); }
      void main(){
        vec4 c = texture(t, v);
        if (glass == 0) { o = c*alpha; return; }
        // Sheer bangs. They are blended by amounts of light, as in the render. The first pass
        // multiplies by the ratio of the color below that gets through, and the second adds their
        // own color (the files were made with the same formula)
        vec3 lin = c.a > 0. ? dec(min(c.rgb/c.a, vec3(1.)))*c.a : vec3(0.), own = enc(lin);
        o = glass == 1 ? vec4(enc(min(lin + 1. - c.a, vec3(1.))) - own, 1. - c.a) : vec4(own, c.a);
      }`,
      ["a"],
    );
    this.sheet = program(
      gl,
      "in vec2 a; out vec2 v; void main(){ v = a*.5 + .5; gl_Position = vec4(a, 0., 1.); }",
      "in vec2 v; out vec4 o; uniform sampler2D t; uniform float alpha; void main(){ o = texture(t, v) * alpha; }",
      ["a"],
    );
    this.full = gl.createVertexArray()!;
    gl.bindVertexArray(this.full);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }

  // An offscreen draft for laying over semi-transparently. Fading each part separately would let
  // the parts hidden underneath show through.
  private sheet: Prog;
  private full: WebGLVertexArrayObject;
  private fbo?: WebGLFramebuffer;
  private tex?: WebGLTexture;
  private w = 0;
  private h = 0;
  layer(alpha: number, paint: () => void) {
    const gl = this.gl,
      W = gl.drawingBufferWidth,
      H = gl.drawingBufferHeight;
    this.fbo ??= gl.createFramebuffer()!;
    this.tex ??= gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    if (this.w !== W || this.h !== H) {
      this.w = W;
      this.h = H;
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        W,
        H,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.tex,
      0,
    );
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    paint();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(this.sheet.p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(this.sheet.u.t, 0);
    gl.uniform1f(this.sheet.u.alpha, alpha);
    gl.bindVertexArray(this.full);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

export class Rig {
  meta!: RigMeta;
  private layers: Gpu[] = [];
  private alt = new Map<string, WebGLTexture>();
  private altLoad = new Map<string, Promise<void>>();
  private altFile?: ReturnType<typeof open<{ img: RigMeta["img"] }>>;
  ready = false;
  /**
   * While floating in the air: the center of the tilt (x, y), the amount raised (half the screen
   * height is 1) and the tilt (radians).
   */
  hover: readonly [number, number, number, number] = [0, 0, 0, 0];
  private stop = new AbortController();
  /**
   * Set after disposal. If it is disposed of in the middle of loading, the pictures that arrive are
   * not used.
   */
  private dead = false;
  private loading?: Promise<void>;
  constructor(
    private r: RigRenderer,
    readonly path: string,
  ) {}

  load(urgent = false): Promise<void> {
    this.loading ??= this.read(urgent).catch((e) => {
      this.loading = undefined;
      throw e;
    });
    return this.loading;
  }
  private async read(urgent: boolean) {
    const { head, body } = await open<RigMeta>(
      stageAsset(`${this.path}.bin`),
      urgent,
      this.stop.signal,
    );
    const extra = Object.values(head.variants ?? {}).flatMap((v) =>
      (v.patch ?? []).map((k) => [v.face!, `~${k}`] as const),
    );
    const [mesh, imgs, small] = await Promise.all([
      inflate(part(body, head.mesh)).then((b) => thicken(b, head.layers)),
      Promise.all(
        head.layers.map((l) => picture(part(body, head.img[l.name]))),
      ),
      Promise.all(
        extra.map(([l, k]) => picture(part(body, head.img[`${l}@${k}`]))),
      ),
    ]);
    if (this.dead) {
      for (const i of [...imgs, ...small]) i.close();
      return;
    }
    this.meta = head;
    const done: Gpu[] = [];
    let load = 0;
    for (const [i, l] of head.layers.entries()) {
      // Handing everything over at once makes the screen stutter, so pause for breath according to
      // the size of the pictures
      if (load > 5e5) {
        await new Promise((r) => setTimeout(r));
        load = 0;
      }
      load += imgs[i].width * imgs[i].height;
      if (this.dead) return this.drop(done, [...imgs.slice(i), ...small]);
      done.push(this.upload(l, mesh, imgs[i]));
    }
    this.layers = done;
    for (const [i, [l, k]] of extra.entries())
      this.alt.set(`${l}/${k}`, this.texture(small[i]));
    this.ready = true;
  }

  /** Hands the mesh, deformation and picture of one part to the GPU. */
  private upload(l: RigLayer, mesh: ArrayBuffer, img: ImageBitmap): Gpu {
    const gl = this.r.gl,
      vao = gl.createVertexArray()!,
      vb = gl.createBuffer()!,
      ib = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Uint16Array(mesh, l.off, l.nv * 2),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.UNSIGNED_SHORT, true, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(
      gl.ELEMENT_ARRAY_BUFFER,
      new Uint16Array(mesh, l.off + l.nv * 4, l.ni),
      gl.STATIC_DRAW,
    );
    gl.bindVertexArray(null);

    // The deformations are passed as a small picture, with vertices across and kinds of movement
    // down
    const rows = Math.ceil(l.nv / TW),
      kinds = Math.max(1, l.keys.length),
      d = new Int8Array(TW * rows * kinds * 2);
    let o = l.off + l.nv * 4 + (l.ni + (l.ni & 1)) * 2;
    for (let k = 0; k < l.keys.length; k++, o += l.nv * 2)
      d.set(new Int8Array(mesh, o, l.nv * 2), k * rows * TW * 2);
    const disp = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, disp);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RG8_SNORM,
      TW,
      rows * kinds,
      0,
      gl.RG,
      gl.BYTE,
      d,
    );
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return { ...l, vao, tex: this.texture(img), disp, bufs: [vb, ib] };
  }

  private drop(layers: Gpu[], imgs: ImageBitmap[] = []) {
    const gl = this.r.gl;
    for (const l of layers) {
      gl.deleteTexture(l.tex);
      gl.deleteTexture(l.disp);
      gl.deleteVertexArray(l.vao);
      for (const b of l.bufs) gl.deleteBuffer(b);
    }
    for (const i of imgs) i.close();
  }
  /** Discards the pictures and vertices. */
  dispose() {
    const gl = this.r.gl;
    this.ready = false;
    this.dead = true;
    this.stop.abort();
    this.drop(this.layers);
    for (const t of this.alt.values()) gl.deleteTexture(t);
    this.layers = [];
    this.alt.clear();
    this.altLoad.clear();
  }

  private texture(img: ImageBitmap): WebGLTexture {
    const gl = this.r.gl,
      tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    img.close();
    return tex;
  }

  /**
   * Loads the variants for an expression ahead of time. There is one file, and only the expressions
   * used are turned back into pictures.
   */
  face(who: string, name: string): Promise<void> {
    const v = this.meta?.variants?.[who],
      key = `${who}/${name}`;
    if (!v?.names.includes(name)) return Promise.resolve();
    let p = this.altLoad.get(key);
    if (!p) {
      this.altFile ??= open<{ img: RigMeta["img"] }>(
        stageAsset(`${this.path}.alt.bin`),
        true,
        this.stop.signal,
      );
      p = this.altFile.then(async ({ head, body }) => {
        // Also open, if there are any, the pictures for blinking while keeping that expression
        const keys = [
            ...v.layers.map((l) => [l, name]),
            ...["~half", "~closed"].map((k) => [v.face!, `${k}@${name}`]),
          ].filter(([l, k]) => head.img[`${l}@${k}`]),
          imgs = await Promise.all(
            keys.map(([l, k]) => picture(part(body, head.img[`${l}@${k}`]))),
          );
        for (const [i, img] of imgs.entries())
          if (this.dead) img.close();
          else this.alt.set(keys[i].join("/"), this.texture(img));
      });
      p.catch(() => {
        this.altLoad.delete(key);
        this.altFile = undefined;
      });
      this.altLoad.set(key, p);
    }
    return p;
  }
  hasFace(who: string, name: string) {
    const v = this.meta?.variants?.[who];
    return !!v?.layers.every((l) => this.alt.has(`${l}/${name}`));
  }

  draw(
    comp: Comp,
    aspect: number,
    prm: (who: string) => Params,
    alpha = 1,
    faces: Faces = {},
    patches: Patches = {},
  ) {
    if (!this.ready || alpha <= 0) return;
    if (alpha < 1) {
      this.r.layer(alpha, () =>
        this.draw(comp, aspect, prm, 1, faces, patches),
      );
      return;
    }
    const gl = this.r.gl,
      p = this.r.p;
    const w = new Float32Array(MAXP);
    gl.useProgram(p.p);
    gl.enable(gl.CULL_FACE);
    /* The mesh folded back at the outline faces away, so it is not drawn */
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1i(p.u.t, 0);
    gl.uniform1i(p.u.disp, 1);
    gl.uniform3f(p.u.comp, comp.s, comp.ox, comp.oy);
    gl.uniform1f(p.u.aspect, aspect);
    gl.uniform4f(p.u.hover, ...this.hover);
    const list: [Gpu, WebGLTexture, number][] = [];
    for (const l of this.layers) {
      const v = this.meta.variants?.[l.who];
      list.push([
        l,
        (v?.layers.includes(l.name) &&
          this.alt.get(`${l.name}/${faces[l.who]}`)) ||
          l.tex,
        1,
      ]);
      // The face is the topmost of the parts that change with the expression. The pictures of the
      // eyes and mouth are laid over it here
      if (l.name !== v?.face) continue;
      for (const [k, a] of patches[l.who] ?? []) {
        const t =
          this.alt.get(`${l.name}/~${k}@${faces[l.who]}`) ??
          this.alt.get(`${l.name}/~${k}`);
        if (t && a > 0) list.push([l, t, a]);
      }
    }
    for (const [l, tex, la] of list) {
      gl.uniform1f(p.u.alpha, la);
      const v = prm(l.who);
      w.fill(0);
      for (const [i, k] of l.keys.entries()) w[i] = (v[k] ?? 0) * l.amp[i];
      gl.uniform1fv(p.u.w, w);
      gl.uniform1i(p.u.n, l.keys.length);
      gl.uniform1i(p.u.rows, Math.ceil(l.nv / TW));
      gl.uniform4f(p.u.rect, ...l.rect);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, l.disp);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.bindVertexArray(l.vao);
      const glass = /(^|-)hairF$/.test(l.name);
      for (const pass of glass ? [1, 2] : [0]) {
        gl.uniform1i(p.u.glass, pass);
        if (pass === 1) gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
        else gl.blendFunc(gl.ONE, pass ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
        gl.drawElements(gl.TRIANGLES, l.ni, gl.UNSIGNED_SHORT, 0);
      }
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);
  }
}
