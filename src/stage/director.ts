// The director. Runs the cuts between shots, the films of the movement, the motion while the page
// is at rest, and the background's camera, all on one clock.

import { stageAsset } from "./assets";
import { Clip, decodable, type Frame, Turn } from "./gl/clip";
import {
  add,
  axes,
  type Cam,
  type Comp,
  clamp,
  cross,
  dot,
  mix,
  mixCam,
  mulS,
  norm,
  smooth,
  sub,
  type V3,
  viewProj,
} from "./gl/core";
import { Figure } from "./gl/figure";
import { type Patches, Rig, RigRenderer } from "./gl/rig";
import { Shadow } from "./gl/shadow";
import { type Look, type Sign, Stage } from "./gl/stage";
import { Hover, Life, lids, Mouth } from "./life";
import { ORDER, SHOTS, type ShotId, TALL } from "./shots";

const RAD = Math.PI / 180;
/**
 * The assets come in two sets, large and small. The same test as the preload decides which one is
 * used (boot.ts)
 */
const SET = window.linaStage?.set ?? "";
/**
 * The pair of film resolutions: [the one used first (the same as the preload in boot.ts), the one
 * used if the connection is fast]
 */
const FILM = window.linaStage?.films ?? ["", ""];
/**
 * Upper limit on the total number of pixels drawn, so that 4K and the like do not get too heavy. A
 * PC with many cores draws 4K as it is
 */
const LIMIT = (navigator.hardwareConcurrency ?? 4) >= 12 ? 8.4e6 : 4.2e6;
const DARK: V3 = [0.012, 0.013, 0.016];
const mix3 = (a: V3, b: V3, t: number): V3 => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Resolves when the next frame is about to be drawn */
const frame = () => new Promise((r) => requestAnimationFrame(r));

/** Blends the looks of two stages. A look is made only of numbers and lists of numbers */
function mixLook(a: Look, b: Look, t: number): Look {
  const o: Record<string, unknown> = {};
  for (const k in a) {
    const x = a[k as keyof Look],
      y = b[k as keyof Look];
    o[k] =
      typeof x === "number"
        ? mix(x, y as number, t)
        : x.map((v, i) => mix(v, (y as readonly number[])[i], t));
  }
  // A painted band that only one side has grows or shrinks where it is (blended with the position
  // on the side where it is not seen, it would slide in from the side)
  for (const [pos, show] of [
    ["band", "bandShow"],
    ["band2", "band2Show"],
  ] as const) {
    if (!a[show]) o[pos] = b[pos];
    if (!b[show]) o[pos] = a[pos];
  }
  return o as unknown as Look;
}

/** Joins the points to pass through, [position, values…], smoothly and without overshooting */
function glide(keys: readonly (readonly number[])[], p: number): number[] {
  const n = keys.length - 1;
  let i = 0;
  while (i < n - 1 && p >= keys[i + 1][0]) i++;
  const a = keys[i],
    b = keys[i + 1],
    h = b[0] - a[0],
    x = clamp((p - a[0]) / h),
    speed = (k: number, c: number) =>
      (keys[k + 1][c] - keys[k][c]) / (keys[k + 1][0] - keys[k][0]),
    slope = (k: number, c: number) => {
      const l = k > 0 ? speed(k - 1, c) : 0,
        r = k < n ? speed(k, c) : 0;
      return l * r > 0 ? ((2 * l * r) / (l + r)) * h : 0;
    };
  return a
    .slice(1)
    .map(
      (v, c) =>
        v * (2 * x ** 3 - 3 * x ** 2 + 1) +
        slope(i, c + 1) * (x ** 3 - 2 * x ** 2 + x) +
        b[c + 1] * (3 * x ** 2 - 2 * x ** 3) +
        slope(i + 1, c + 1) * (x ** 3 - x ** 2),
    );
}

/**
 * Between two cameras. Swings around the point of gaze (a straight blend would pass through the
 * inside of the person)
 */
function swing(a: Cam, b: Cam, t: number): Cam {
  if (t >= 1) return b;
  const ball = (c: Cam) => {
      const d = sub(c.eye, c.target),
        r = Math.hypot(...d),
        z = norm(d),
        x = norm(cross([0, 1, 0], z));
      return {
        r,
        yaw: Math.atan2(d[0], d[2]),
        pitch: Math.asin(z[1]),
        roll: Math.atan2(dot(c.up, x), dot(c.up, cross(z, x))),
      };
    },
    p = ball(a),
    q = ball(b),
    { target, fov } = mixCam(a, b, t),
    turn = q.yaw - p.yaw,
    yaw = p.yaw + (turn - Math.round(turn / (2 * Math.PI)) * 2 * Math.PI) * t,
    pitch = mix(p.pitch, q.pitch, t),
    roll = mix(p.roll, q.roll, t),
    z: V3 = [
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    ],
    x = norm(cross([0, 1, 0], z));
  return {
    eye: add(target, mulS(z, mix(p.r, q.r, t))),
    target,
    up: add(mulS(x, Math.sin(roll)), mulS(cross(z, x), Math.cos(roll))),
    fov,
  };
}
/**
 * Partway through changing the stage's lettering from a to b. Lettering found in both is not faded
 * out: only its strength is blended
 */
function mixSigns(a: readonly Sign[], b: readonly Sign[], t: number): Sign[] {
  const left = [...a],
    out = b.map((s) => {
      const i = left.findIndex(
          (q) =>
            q.key === s.key && (s.flat || Math.hypot(...sub(q.o, s.o)) < 0.05),
        ),
        q = i < 0 ? undefined : left.splice(i, 1)[0];
      return {
        ...s,
        show: q ? mix(q.show, s.show, t) : s.show,
        alpha: mix(q?.alpha ?? 0, s.alpha, t),
      };
    });
  return [...left.map((s) => ({ ...s, alpha: s.alpha * (1 - t) })), ...out];
}

/**
 * Turns the camera around the point of gaze (the same movement as camX / camY at the time of
 * shooting)
 */
function orbit(c: Cam, dYaw: number, dPitch: number): Cam {
  const d = [
    c.eye[0] - c.target[0],
    c.eye[1] - c.target[1],
    c.eye[2] - c.target[2],
  ];
  const r = Math.hypot(...d),
    yaw = Math.atan2(d[0], d[2]),
    pitch = Math.asin(d[1] / r);
  const look = (y: number, p: number) => {
    const z: V3 = [
      Math.sin(y) * Math.cos(p),
      Math.sin(p),
      Math.cos(y) * Math.cos(p),
    ];
    const x = norm(cross([0, 1, 0], z));
    return { z, x, y: cross(z, x) };
  };
  const a = look(yaw, pitch),
    b = look(yaw + dYaw, pitch + dPitch),
    ux = dot(c.up, a.x),
    uy = dot(c.up, a.y);
  const at = (k: 0 | 1 | 2) => c.target[k] + b.z[k] * r,
    up = (k: 0 | 1 | 2) => b.x[k] * ux + b.y[k] * uy;
  return {
    eye: [at(0), at(1), at(2)],
    target: c.target,
    fov: c.fov,
    up: [up(0), up(1), up(2)],
  };
}

/**
 * At the opening, the seconds the loading mark takes to fly from the middle of the screen to Lina's
 * face
 */
export const FLY = 0.34;
/**
 * Lighting of the opening: [until this many seconds, brightness]. While it is dark, the logo mark
 * (dawn in index.ts) is shown in the same place, so the mark and her own face appear to take turns
 */
const DAWN: readonly (readonly [number, number])[] = [
  [FLY + 0.02, 0],
  [FLY + 0.09, 0.9],
  [FLY + 0.18, 0],
  [FLY + 0.24, 1],
  [FLY + 0.29, 0],
];
const lamp = (sec: number) => DAWN.find(([t]) => sec < t)?.[1] ?? 1;

/**
 * idle: at rest and alive / leave: returning to the neutral pose / play: moving by film
 * cut: moving when a film cannot be used / turn: grabbed and being turned
 */
export type Phase = "loading" | "idle" | "leave" | "play" | "cut" | "turn";
type Who = "lina" | "mia";
/**
 * A large name that squarely faces the screen. The text side decides its place, and it floats
 * within the stage. x and y are the left end of the baseline (0 is the middle of the screen, ±1
 * its edges), and size is the height of one character (half the screen height is 1)
 */
export interface Plate {
  x: number;
  y: number;
  size: number;
}

export class Director {
  phase: Phase = "loading";
  /** The current shot */ shot: ShotId = "hero";
  /** The shot to go to */ target: ShotId = "hero";
  /**
   * How far a scroll is under way (-0.5 to 0.5). The camera responds by moving a little, even
   * before the section changes
   */
  scroll = 0;
  /** The reduced motion setting. The camera does not fly; the pictures are swapped quietly */
  calm = false;
  /** The button that stops motion is pressed. There is no blinking either */ frozen = false;
  /** Stops motion, or starts it again. In the middle of a blink, the eyes open before it stops */
  freeze(on: boolean) {
    this.frozen = on;
    if (!on) {
      // The films to the neighbours were not fetched while it was stopped
      if (!this.calm && this.phase === "idle") void this.preload(this.shot);
      return;
    }
    this.life.lina.blink = this.life.mia.blink = 0;
    // If she is in the middle of speaking, the mouth closes too
    this.mouth.lina.say(0);
    this.mouth.mia.say(0);
  }
  /**
   * Whether the screen is one where the person stands beside the text (on a portrait screen they
   * stand above it)
   */
  side: () => boolean = () => this.aspect > 1.05;
  /**
   * On a narrow screen, how far below the top of the screen the start of the section is (0 to 1).
   * The person follows it there
   */
  sink: (id: ShotId) => number = () => 0;
  /**
   * How far down the departure point was when the menu jumped in one go. Measured at the
   * destination, the person would vanish off the screen, so it stays as it was when the menu was
   * pressed until they arrive
   */
  private moor?: Partial<Record<ShotId, number>>;
  private leaping = false;
  /**
   * Whether the current move came from the menu. The text is being kept waiting, so a portrait
   * screen can be used widely
   */
  private roomy = false;
  /** The text is about to be scrolled in one go. go is called right after this */
  leap(to: ShotId) {
    if (to === this.target) return;
    this.moor = {
      [this.from]: this.sunk(this.from),
      [this.shot]: this.sunk(this.shot),
    };
    this.leaping = true;
  }
  private sunk(id: ShotId) {
    return this.moor && id !== this.target
      ? (this.moor[id] ?? 0)
      : this.sink(id);
  }
  /** Where the names float */ plates: Partial<Record<ShotId, Plate>> = {};
  /** For testing. Fixes the values of the motion */
  fix?: Record<string, number>;
  /** The actual values of the current camera, shown in a corner of the screen */
  view = { yaw: 0, pitch: 0 };
  readonly life = { lina: new Life("lina"), mia: new Life("mia", 0.8) };
  /** The rise and fall and the tilt while sitting afloat in the air */
  readonly hover = new Hover();
  /** The mouth while speaking */ readonly mouth = {
    lina: new Mouth(),
    mia: new Mouth(),
  };
  private lips: Record<string, readonly (readonly [string, number])[]> = {};
  onframe: (d: Director) => void = () => {};
  /** A screen refresh on which the stage was not drawn because it is hidden behind the text */
  onskip: () => void = () => {};
  /** When it cannot move at once because it is waiting for assets to load */
  onwait: (on: boolean) => void = () => {};
  /** Whether the screen is one where the text lies over the stage and flows vertically */
  flowing: () => boolean = () => false;
  /** Where the text of the section starts (px from the left of the screen) */
  column: (id: ShotId) => number = () => Infinity;
  /** What it answered since the screen last changed size */
  private columns: Partial<Record<ShotId, number>> = {};
  /**
   * When the pictures of the section could not be loaded (asks for a still picture instead).
   * Receives undefined once they can be
   */
  onmiss: (id: ShotId | undefined) => void = () => {};
  /** When it turns out that the environment cannot put out films frame by frame */
  onplain: () => void = () => {};
  /** When it turns out that the stage cannot be drawn */
  onfail: () => void = () => {};
  /**
   * When the shapes of the stage's lettering have arrived. Asks for the name in the text to be
   * swapped for them
   */
  onletters: () => void = () => {};
  get lettered() {
    return this.stage.lettered;
  }
  /** The stage is hidden under the text. Draws less often */ covered = false;
  /**
   * On a narrow screen, the range covered by the backing of the text (px from the top of the
   * screen)
   */
  veil: readonly [number, number] = [Infinity, Infinity];
  /**
   * Whether a face on the stage would be sunk under the backing of the text and go unseen. The
   * backing thickens over 70px from its upper edge
   */
  get dim() {
    const f = this.faceAt("lina", true) ?? this.faceAt("mia", true);
    return (
      this.covered || (!!f && f.y > this.veil[0] + 36 && f.y < this.veil[1])
    );
  }
  /** Not touched for a while. Draws a little less often */ lazy = false;

  private gl!: WebGL2RenderingContext;
  private stage!: Stage;
  private fig!: Figure;
  private rr!: RigRenderer;
  private shade!: Shadow;
  private clips = new Map<string, Clip>();
  private turns = new Map<ShotId, Turn>();
  private rigs = new Map<ShotId, Rig>();
  private W = 0;
  private H = 0;
  private aspect = 1;
  private comp: Comp = { s: 1, ox: 0, oy: 0 };
  private cam?: Cam;
  private figRect: readonly number[] = [0, 0, 1, 1];
  private pts: number[] = [];

  private from: ShotId = "hero";
  private first = true;
  private clip?: Clip;
  /** Playback position of the film (frames) */ private pos = 0;
  private idx = -1;
  private rate = 1;
  private cutT = 0;
  private wait = 0;
  /**
   * 1 for the layered picture only, 0 for the film only. toRig says which one it is heading towards
   */
  private mixRig = 0;
  private toRig = true;
  private leaving = 0;
  /** Seconds taken to return to the neutral pose */ private leaveSec = 0.07;
  /**
   * For joining one film to the next without stopping. The previous picture is laid over briefly
   * and faded out. The camera and the stage are blended from the previous look
   */
  private join?: {
    t: number;
    sec: number;
    rect: readonly number[];
    cam: Cam;
    comp: Comp;
    pts: readonly number[];
    look: Look;
    signs: readonly Sign[];
  };
  /** The look now shown on the stage */ private scene?: Look;
  /**
   * The time of the jump from the middle of the previous film, after scrolling on again. 0 if there
   * has been no jump
   */
  private hopped = 0;
  private dolly = 0;
  /** A slight drift, as if hand-held */ private drift = 0;
  private zoom = 0;
  /** How much the name plate follows the current camera */ private follow = 0;
  /** Strength of the wall lettering that is seen only while grabbed and turned */
  private around = 0;
  private last = 0;
  private running = false;
  /** The time the resting pose was last reached */ private landed = 0;
  /**
   * Whether the stage has almost arrived at that section. The text waits for this before it appears
   */
  near(id: ShotId) {
    if (this.phase === "loading" || this.missing) return true;
    if (this.shot !== id) return false;
    // Someone who keeps scrolling gets to read without waiting for the camera
    if (this.hopped) return performance.now() - this.hopped > 200;
    const c = this.clip,
      p = c?.head.prog,
      tall = this.side() ? undefined : TALL[`${this.from}_${id}`]?.text,
      /** The frame at which the text appears */ cue =
        c && tall !== undefined ? tall * (c.count - 1) : c?.head.text;
    return (
      this.phase === "idle" ||
      this.phase === "cut" ||
      (this.phase === "play" &&
        this.hold <= 0 &&
        (!c ||
          !p ||
          (cue === undefined
            ? p[Math.max(0, this.idx)] > 0.62
            : this.idx >= cue)))
    );
  }
  /** Fineness of the drawing. Lowered on slow devices to keep things smooth */
  private res = 1;
  /**
   * The record of frame durations, the value before the fineness was changed, the count of times
   * there was headroom, and the mark that it will not be changed again
   */
  private gaps: number[] = [];
  private tuned?: { res: number; mid: number };
  private easy = 0;
  private settled = false;
  private count = 0;
  private dark = 0;
  private drawn = "";
  private held = false;
  private camX = 0;
  private camY = 0;
  private ptr: [number, number] = [0, 0];
  private ptrT = -99;
  /** Seconds since arriving at the current section and starting to move */
  private stayed = 99;
  private mood: Partial<
    Record<Who, { face: string; until: number; ending?: boolean }>
  > = {};
  /**
   * The angle being turned. deg is the angle from the resting pose (degrees), goal is where the
   * finger is. home means it has returned from the film to the layered picture
   */
  private spin = {
    on: false,
    held: false,
    rush: false,
    home: false,
    deg: 0,
    vel: 0,
    goal: 0,
  };
  /** How strongly the lines under the text are weakened (left, right) */
  private quiet: [number, number] = [0, 0];

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      antialias: true,
      alpha: false,
      failIfMajorPerformanceCaveat: true,
    });
    if (!gl) throw new Error("webgl2");
    this.gl = gl;
    this.build();
    // If the GPU goes down, rebuild all the pictures and resume from the destination section
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      for (const c of [...this.clips.values(), ...this.turns.values()])
        c.stop();
      // Trying to delete them after the context is back gets refused as objects of another
      // context, with a flood of warnings
      for (const r of this.rigs.values()) r.dispose();
      this.rigs.clear();
      this.phase = "loading";
      Object.assign(this.spin, {
        on: false,
        held: false,
        home: false,
      });
      // If it does not come back soon, show the still picture
      clearTimeout(this.dark);
      this.dark = window.setTimeout(() => this.onmiss(this.target), 2500);
    });
    canvas.addEventListener("webglcontextrestored", () => {
      this.build();
      // The stage's lettering is rebuilt too. Until it arrives, keep the name in the text shown
      this.onletters();
      // Anything requested while the context was down was made with the old tools, so rebuild
      // that as well
      for (const r of this.rigs.values()) r.dispose();
      this.rigs.clear();
      this.last = 0;
      this.missing = false;
      this.recover();
    });
    // Give up the decoders when sent to the background, and prepare the films to the neighbours
    // again on return. One that is in the middle of getting a move ready is left alone
    document.addEventListener("visibilitychange", () => {
      if (this.phase !== "idle" || this.spin.on || this.moving) return;
      if (document.hidden)
        for (const c of [...this.clips.values(), ...this.turns.values()])
          c.stop();
      else void this.preload(this.shot);
    });
    addEventListener(
      "pointermove",
      (e) => {
        this.ptr = [
          (e.clientX / innerWidth) * 2 - 1,
          1 - (e.clientY / innerHeight) * 2,
        ];
        if (e.pointerType === "mouse") this.ptrT = performance.now() / 1000;
      },
      { passive: true },
    );
  }
  /** Whether the sheet that blurs the background has already been prepared */
  private warmed = false;
  private build() {
    this.warmed = false;
    this.stage = new Stage(this.gl, () => this.onletters());
    this.fig = new Figure(this.gl);
    this.rr = new RigRenderer(this.gl);
    this.shade = new Shadow(this.gl);
  }

  /** The set of films to load from now on, and the highest it may be raised to */
  private film = FILM[0];
  private best = FILM[1];
  /** Time during which decoding has not kept up in the current film (seconds) */
  private lag = 0;
  private gauged?: Promise<void>;
  /**
   * Looks at the speed of everything that arrived first, and raises or lowers the set of films.
   * What has already been loaded is used as it is
   */
  private async gauge() {
    // transferSize is 0 for things that were still on hand. Those that only came back as "not
    // changed" (304) are a few hundred bytes
    const got = (
        performance.getEntriesByType("resource") as PerformanceResourceTiming[]
      ).filter((e) => e.transferSize && e.name.startsWith(location.origin)),
      size = got.reduce((n, e) => n + e.transferSize, 0);
    if (size < 2e5) return; // If only a little has arrived, the speed cannot be told
    // Add up only the time spent transferring. The waiting in between is not counted
    let busy = 0,
      end = 0;
    for (const e of got.sort((a, b) => a.requestStart - b.requestStart)) {
      busy += Math.max(0, e.responseEnd - Math.max(end, e.requestStart));
      end = Math.max(end, e.responseEnd);
    }
    const mbps = (size * 8) / Math.max(1, busy) / 1000,
      slow = mbps < 2.5;
    if (slow) this.film = "";
    else if (this.film === this.best || mbps < 6) return;
    // The upper set has films 3776 pixels wide. Moving up on a device that cannot decode them
    // would leave just those stretches without film
    else if (await decodable({ codec: "avc1.640033", w: 1888, h: 1120 }))
      this.film = this.best;
    else return;
    try {
      // Drop the flag if the site is opened away from home on a slow connection
      if (slow) localStorage.removeItem("fast");
      else localStorage.fast = 1;
    } catch {
      /* It does no harm if saving is refused */
    }
  }
  /**
   * The device could not keep up with decoding. Go down one step to a lighter set of films, and
   * load the preloads again too
   */
  private ease() {
    if (!this.film) return;
    this.film = this.best = this.film === "@3" ? "@2" : "";
    for (const list of [this.clips, this.turns] as Map<string, Clip | Turn>[])
      for (const [k, c] of list) {
        if (c === this.clip && !c.failed) continue;
        c.stop();
        c.cancel();
        list.delete(k);
      }
  }

  clipOf(a: string, b: string) {
    const k = `${a}_${b}`;
    let c = this.clips.get(k);
    if (!c) {
      c = new Clip(stageAsset(`films/${k}${this.film}.bin`));
      this.clips.set(k, c);
    }
    return c;
  }
  turnOf(id: ShotId) {
    let c = this.turns.get(id);
    if (!c) {
      c = new Turn(stageAsset(`films/turn_${id}${this.film && "@2"}.bin`));
      this.turns.set(id, c);
    }
    return c;
  }
  rigOf(id: ShotId) {
    let r = this.rigs.get(id);
    if (!r) {
      r = new Rig(this.rr, `rigs/${id}${SET}`);
      this.rigs.set(id, r);
    }
    return r;
  }

  // --- Starting

  /** Starts from the entrance movement */
  async start() {
    const c = this.clipOf("intro", "hero");
    try {
      await Promise.all([c.load(), this.rigOf("hero").load()]);
    } catch {
      return this.still("hero");
    }
    c.arm();
    await c.first();
    this.play(c, "hero", 0, "hero");
    // Wait on the first frame until a little before the lighting is fully up
    this.hold = FLY + 0.25;
    this.run();
  }
  /** Seconds since the first frame of the opening was shown */
  private dawn = 0;
  /**
   * Whether the opening lighting is fully up. It also counts as fully up when the opening was cut
   * short, by moving to another section partway, the drawing going down, and so on
   */
  get dawned() {
    return !this.first || this.dawn >= DAWN.at(-1)![0];
  }
  /** The opening lighting changed. Receives the brightness */
  onlamp: (lit: number) => void = () => {};
  /**
   * Where Lina's head is in the first frame of the opening, and the size of the logo mark laid over
   * it (screen px)
   */
  get dawnAt() {
    const c = this.place("hero"),
      h = this.canvas.clientHeight,
      // In portrait, the head runs off the screen. Fit to the face rather than the head, so that
      // both eyes of the mark are on screen
      [x, y, size] = this.side()
        ? [-0.26, 0.371, 0.765]
        : [-0.147, 0.314, 0.474];
    return {
      x:
        (((c.ox + x * c.s) / this.aspect) * 0.5 + 0.5) *
        this.canvas.clientWidth,
      y: (0.5 - (c.oy + y * c.s) * 0.5) * h,
      size: size * c.s * h,
    };
  }

  /** Skips the movement and rests on that shot from the start */
  async still(id: ShotId) {
    await this.rigOf(id).load();
    this.land(id);
    this.mixRig = 1;
    this.first = false;
    this.stayed = 0;
    this.run();
    void this.preload(id);
  }

  /**
   * Puts the stage up again. Keeps fetching until the destination's pictures are all there, and
   * shows the still picture if it takes long
   */
  private recover() {
    this.phase = "loading";
    clearTimeout(this.dark);
    this.dark = window.setTimeout(() => this.onmiss(this.target), 2500);
    void this.late().then(() => {
      if (this.phase === "loading") return;
      clearTimeout(this.dark);
      this.onmiss(undefined);
    });
  }

  /**
   * While the still picture is shown, waits for the current section's pictures and starts moving.
   * If the section changes partway, waits for that one instead
   */
  async late() {
    /** The section changed, or the connection came back */
    const change = () =>
      new Promise<undefined>((r) => (this.changed = () => r(undefined)));
    for (;;) {
      const id = this.target,
        got = this.rigOf(id)
          .load(true)
          .then(
            () => true,
            () => false,
          );
      const ok = await Promise.race([got, change()]);
      // Do not overwrite if the stage started moving from somewhere else while waiting
      if (this.phase !== "loading") return;
      if (ok && this.target === id) return this.still(id);
      // It did not arrive. Fetch again when the section changes, or after a while
      if (ok === false && this.target === id)
        await Promise.race([sleep(8000), change()]);
    }
  }

  /**
   * If the pictures of a section left as a still picture arrive later, returns it to the moving
   * pictures on the spot. Also called when the connection comes back
   */
  async mend() {
    const id = this.shot;
    // If it is waiting to load, have it fetch now without waiting for the next time
    if (this.phase === "loading") return this.changed();
    if (!this.missing || this.moving) return;
    await this.rigOf(id)
      .load(true)
      .catch(() => {});
    if (!this.missing || this.moving || this.shot !== id || this.target !== id)
      return;
    if (!this.rigOf(id).ready) {
      // Still not here. Some dropouts send no online notice, so try again by itself after a while
      clearTimeout(this.again);
      this.again = window.setTimeout(() => void this.mend(), 8000);
      return;
    }
    this.missing = false;
    this.land(id);
    this.mixRig = 1;
    this.onmiss(undefined);
    void this.preload(id);
  }

  /** Treats the resting pose of that shot as reached just now */
  private land(id: ShotId) {
    const m = this.rigOf(id).meta;
    this.clip?.stop();
    if (id !== this.shot) this.unwind();
    this.join = undefined;
    this.hopped = 0;
    this.gone = this.faint = 0;
    this.waiting = false;
    this.from = this.shot = id;
    this.landed = performance.now();
    // Change the placement too, without waiting for the next draw. If the position of the face
    // were asked for while the previous section's placement remained, the bubble would appear in
    // the wrong place
    this.resize();
    this.comp = this.place(id);
    if (this.phase === "loading") this.target = id;
    if (this.target === id) this.moor = undefined;
    this.cam = this.rest(id);
    this.pts = m.pts;
    this.phase = "idle";
    this.toRig = true;
    this.camX = this.camY = this.zoom = 0;
    this.mood = {};
    this.life.lina.reset();
    this.life.mia.reset();
    this.life.lina.float = !!SHOTS[id].float;
  }
  /**
   * Treats turning as stopped. If the angle being headed for in the previous section remained, the
   * person would be stuck facing sideways, without even blinking
   */
  private unwind() {
    Object.assign(this.spin, {
      on: false,
      held: false,
      rush: false,
      home: false,
      deg: 0,
      vel: 0,
      goal: 0,
    });
  }
  /** The camera of the resting pose */
  private rest(id: ShotId): Cam {
    const c = this.rigOf(id).meta.cam;
    return {
      eye: [c[0], c[1], c[2]],
      target: [c[3], c[4], c[5]],
      up: [c[6], c[7], c[8]],
      fov: c[9],
    };
  }

  private run() {
    if (this.running) return;
    this.running = true;
    this.gauged = this.gauge().catch(() => {});
    requestAnimationFrame(this.tick);
  }

  /**
   * Loads the movements and pictures to the neighbouring shots ahead of time. Loads those one
   * further on too, for when the visitor keeps scrolling. Discards the pictures of distant shots
   */
  private async preload(id: ShotId) {
    const i = ORDER.indexOf(id),
      at = (...k: number[]) => k.map((j) => ORDER[i + j]).filter(Boolean),
      near = at(1, -1),
      wide = at(1, -1, 2, -2);
    // Never discard the picture now being shown, whatever happens
    for (const [k, r] of this.rigs)
      if (k !== id && k !== this.shot && !wide.includes(k)) {
        r.dispose();
        this.rigs.delete(k);
      }
    // Let go of the films of sections left behind too. When needed again, they can be read from
    // what the browser has kept
    for (const [k, t] of this.turns)
      if (k !== id) {
        t.stop();
        t.cancel();
        this.turns.delete(k);
      }
    for (const [k, c] of this.clips)
      if (
        c !== this.clip &&
        k.split("_").some((n) => n !== id && !wide.includes(n as ShotId))
      ) {
        c.stop();
        c.cancel();
        this.clips.delete(k);
      } else if (c !== this.clip && !k.startsWith(`${id}_`)) c.stop(); // Its frames are not needed from here
    await this.rigOf(id)
      .load()
      .catch(() => {});
    await this.gauged;
    for (const n of near) {
      if (this.target !== id) return;
      await Promise.all([
        this.calm ? undefined : this.clipOf(id, n).load(),
        this.rigOf(n).load(),
      ]).catch(() => {});
    }
    // In a tab sent to the background, the decoders stay closed (visibilitychange)
    if (this.calm || document.hidden) return;
    if (this.phase !== "idle" || this.shot !== id) return;
    for (const n of near) this.clipOf(id, n).arm();
    // Hand the first frame to the GPU once. Only the first hand-over takes time, and it would
    // make the start of the movement stutter
    for (const n of near) {
      const c = this.clipOf(id, n);
      await c.first();
      await sleep(80);
      // Right after arriving, the previous film is still visible. Wait until the layered picture
      // has fully taken over
      await this.until(() => this.mixRig >= 1 || this.phase !== "idle");
      if (this.phase !== "idle" || this.shot !== id || this.spin.on) return;
      const f = c.peek();
      if (f) this.fig.upload(f);
    }
    // Wait a little, so as not to load more for someone who leaves soon after coming. On a thin
    // connection, where even the best films are the small ones, do not load more at all
    if (!FILM[1]) return;
    await sleep(this.film || !FILM[0] ? 1200 : 6000);
    for (const n of wide.slice(near.length)) {
      if (
        this.phase !== "idle" ||
        this.shot !== id ||
        this.target !== id ||
        document.hidden
      )
        return;
      const k = ORDER[(i + ORDER.indexOf(n)) / 2];
      await Promise.all([this.clipOf(k, n).load(), this.rigOf(n).load()]).catch(
        () => {},
      );
    }
  }
  /**
   * While moving, also decodes the film to the one beyond, up to where it can be jumped into. If
   * the visitor scrolls on, it can be switched to at once
   */
  private async ahead(id: ShotId, dir: number) {
    const n = ORDER[ORDER.indexOf(id) + dir],
      on = () =>
        this.phase === "play" && this.shot === id && this.target === id;
    if (!n || this.calm) return;
    const c = this.clipOf(id, n);
    await Promise.all([c.load(), this.rigOf(n).load()]).catch(() => {});
    if (c.ready && !c.failed && on()) await c.reach(c.hop);
  }

  // --- Moving

  go(id: ShotId) {
    this.target = id;
    // When scrolled by finger, the person follows the text too. The destination section always
    // follows the text (sunk)
    if (!this.leaping) this.moor = undefined;
    this.leaping = false;
    this.changed();
    if (id !== this.shot && !this.spin.on && this.phase !== "loading")
      void this.next();
    if (this.spin.on) this.unspin();
  }

  /**
   * Waits until the bands have covered the window. dir is the direction of travel. Calling open on
   * what is returned makes the bands pass away (it returns the ms until they start to). label is
   * for when the destination changes
   */
  oncut: (
    to: ShotId,
    dir: number,
  ) => Promise<{ open: () => number; label: (to: ShotId) => void }> =
    async () => ({
      open: () => 0,
      label: () => {},
    });
  private moving = false;
  /** About to go back the way it came. Brakes the current film */
  private back = false;
  private missing = false;
  /**
   * Waiting for assets. A large name left on the sunken stage would overlap the next text, which
   * appears first, so it is hidden while waiting
   */
  private waiting = false;
  /**
   * How faded the names are (0 to 1). gone is the share of the previous section's name, for when it
   * moved on with the name still hidden
   */
  private faint = 0;
  private gone = 0;
  /**
   * How much of the name has been written out (0 to 1). While negative, writing has not started yet
   */
  private ink = 1;
  /**
   * Writes out the stage's name from now. For when it takes over from the small name on the still
   * picture
   */
  write() {
    if (!this.calm) this.ink = -0.3;
  }
  private again = 0;
  private changed = () => {};
  /** Waits for assets. Gives up and returns if the destination changes or the time limit comes */
  private async within(p: Promise<unknown>, ms: number) {
    const ok = p.then(
      () => true,
      () => false,
    );
    return Promise.race([
      ok,
      new Promise<boolean>((r) => (this.changed = () => r(false))),
      sleep(ms).then(() => false),
    ]);
  }
  private async next() {
    if (this.moving) return;
    this.moving = true;
    /**
     * While the bands are covering, do not open them even if the destination changes; just get the
     * new destination ready
     */
    let veil: Awaited<ReturnType<Director["oncut"]>> | undefined;
    try {
      while (this.target !== this.shot) {
        await this.until(() => this.phase !== "loading");
        if (this.target === this.shot) break;
        const goal = this.target,
          a = ORDER.indexOf(this.shot),
          b = ORDER.indexOf(goal),
          dir = Math.sign(b - a),
          /**
           * In the middle of a film, or just arrived with the film's picture still showing. From
           * here it can jump into the next film without stopping
           */
          live = () =>
            this.idx >= 0 &&
            !!this.cam &&
            (this.phase === "play" ||
              (this.phase === "idle" && this.mixRig < 1 && !this.spin.on)),
          // If scrolled two on in a row, pass through the section in between too. If its film is
          // not on hand yet, head straight for the destination
          step = ORDER[a + dir],
          pass =
            Math.abs(b - a) === 2 &&
            live() &&
            this.clipOf(this.shot, step).ready &&
            !!this.rigs.get(step)?.ready,
          to = pass ? step : goal;
        // Do not keep the bands over the window while waiting for assets. If the destination is
        // not on hand yet, open them for now so the text can be read
        if (veil && !this.rigs.get(to)?.ready) {
          veil.open();
          veil = undefined;
        }
        const near = pass || Math.abs(b - a) === 1,
          start = near ? this.shot : ORDER[b - dir];
        const c = this.clipOf(start, to),
          since = performance.now(),
          wait = setTimeout(() => {
            this.waiting = true;
            this.onwait(true);
          }, 160);
        // Stop preloads that have not arrived yet, and give the connection to what is needed now
        for (const o of [...this.clips.values(), ...this.turns.values()])
          if (o !== c) o.cancel();
        for (const [k, r] of this.rigs)
          if (k !== to && k !== this.shot && !r.ready) {
            r.dispose();
            this.rigs.delete(k);
          }
        // With the reduced motion setting, films are not used. They are not even fetched
        const clip = this.calm ? undefined : c.load(true);
        clip?.catch(() => {});
        const got = await this.within(this.rigOf(to).load(true), 9000),
          // If already in motion, do not wait too long for the film. If it is not in time,
          // dissolve from the current picture to the arrived one
          film =
            !!clip &&
            got &&
            this.target === goal &&
            (c.ready || (await this.within(clip, live() ? 300 : 900)));
        clearTimeout(wait);
        // The destination changed. Leave the sunken stage as it is until the next pictures are
        // all there (bringing it back would make it flash at every change)
        if (this.target !== goal) continue;
        // After a long wait, the visitor has already started reading the text. Do not cover with
        // bands; swap only the inside of the sunken stage
        const long = performance.now() - since > (this.flowing() ? 500 : 1200),
          still = this.calm || (got && long && !(near && film && !c.failed));
        if (!still) this.onwait(false);
        if (!got) {
          this.onwait(false);
          // If the previous film is still playing, wait until it arrives. Changing only the
          // destination partway would leave no picture of the place arrived at
          await this.until(
            () => this.phase === "idle" || this.phase === "loading",
          );
          if (this.phase === "loading") return;
          if (this.target !== goal) continue;
          // The pictures do not arrive. Show the still picture, and try again at the next move
          this.missing = true;
          this.unwind();
          this.from = this.shot = to;
          this.onmiss(to);
          setTimeout(() => void this.mend());
          return;
        }
        if (this.missing) {
          this.missing = false;
          this.land(to);
          this.mixRig = 1;
          this.onwait(false);
          this.onmiss(undefined);
          continue;
        }
        if (still) {
          this.canvas.style.opacity = "0";
          await sleep(190);
          // The GPU may have gone down while waiting, discarding the pictures. In that case, do
          // not leave the stage hidden; wait once more
          const ready = !!this.rigs.get(to)?.ready;
          if (ready) {
            this.land(to);
            this.first = false;
            this.mixRig = 1;
          }
          this.canvas.style.opacity = "";
          if (!ready) continue;
          this.onwait(false);
          void this.preload(to);
          continue;
        }
        // This device could not decode films of this resolution. Get them again from the set one
        // step lighter
        if (
          film &&
          c.failed &&
          this.film &&
          typeof VideoDecoder !== "undefined"
        ) {
          this.ease();
          continue;
        }
        if (this.spin.on) {
          this.unspin();
          await this.until(() => !this.spin.on || this.phase === "loading");
        }
        if (!veil && near && (!film || c.failed) && live()) {
          this.melt(to);
          void this.preload(to);
          continue;
        }
        if (veil || !near || !film || c.failed) {
          // For a distant section, go as far as its neighbour while hidden by the bands, and show
          // only the arrival. Cover without waiting, even in the middle of the previous move
          veil ??= await this.oncut(to, dir);
          veil.label(this.target);
          // The GPU may have gone down behind the bands and taken the pictures with it
          if (this.target !== goal || !this.rigs.get(to)?.ready) continue;
          if (film && !c.failed) {
            const skip = Math.round((c.count - 1) * SHOTS[to].enter);
            await c.reach(skip);
            this.play(c, to, skip, start);
            this.hold = Infinity;
            await this.until(() => this.idx >= 0 || this.phase !== "play");
          } else {
            this.land(to);
            this.first = false;
            this.mixRig = 1;
          }
          // So that the movement does not finish behind the bands, wait on the first frame until
          // they have started to pass and it is seen a little
          this.hold = veil.open() / 1000 + 0.14;
          veil = undefined;
        } else {
          const now = this.clip;
          let skip = 1;
          if (live()) {
            if (
              this.phase === "play" &&
              to === this.from &&
              now?.head.prog &&
              c.head.prog
            ) {
              // Going back the way it came. While braking, decode up to the same place in the
              // film that runs the other way
              this.back = true;
              skip = this.match(now, Math.min(this.idx + 3, now.count - 1), c);
            } else skip = c.hop; // Scrolled on: jump into the next film where its camera is moving
          }
          await c.reach(skip);
          const turned = this.back;
          this.back = false;
          if (this.target !== goal) {
            c.stop();
            continue;
          }
          if (live() && !c.failed)
            this.play(c, to, skip, start, turned ? 0.034 : 0.13);
          else {
            // It had arrived and come to rest while waiting. Start from the beginning
            if (skip > 1) await c.reach(1);
            if (this.phase === "idle")
              this.leave(
                0.07,
                Math.max(this.life.lina.gain, this.life.mia.gain, 0.25),
              );
            await this.until(() => this.leaving <= 0 || this.phase !== "leave");
            if (this.phase !== "leave") {
              // A film has only just been started and shows no picture yet, or one that failed is
              // being cut short. Look again at the next frame: without the pause, nothing in this
              // loop would wait, and the page would freeze
              await frame();
              continue;
            }
            this.play(c, to, 1, start);
          }
          void this.ahead(to, dir);
        }
        await this.until(
          () =>
            this.phase === "idle" ||
            this.phase === "loading" ||
            this.target !== this.shot,
        );
        if (this.phase === "loading") return;
      }
      if (!this.missing) void this.preload(this.shot);
      // Back at a section that was left with only its still picture
      else setTimeout(() => void this.mend());
    } finally {
      veil?.open();
      this.waiting = false;
      this.onwait(false);
      this.back = false;
      this.moving = false;
    }
  }
  /** Keeps the current picture, ready to lay it over the next one and fade it out */
  private keep(sec: number) {
    if (!this.cam || !this.scene || this.idx < 0) return;
    this.fig.keep();
    return {
      t: 0,
      sec,
      rect: this.figRect,
      cam: this.cam,
      comp: this.comp,
      pts: this.pts,
      look: this.scene,
      signs: this.stage.signs,
    };
  }
  /** For when the film is not in time. Dissolves from the current picture to the arrived one */
  private melt(to: ShotId) {
    const join = this.keep(0.26);
    this.land(to);
    this.join = join;
    this.hopped = performance.now();
    this.first = false;
    this.stayed = 0;
    this.mixRig = 1;
  }
  /**
   * The picture in the reverse film c that is nearest to frame i of film a. Choosing by the
   * camera's progress alone would not match the position of the body
   */
  private match(a: Clip, i: number, c: Clip) {
    const f = a.frames[i],
      p = a.pts[i] ?? [],
      mid = (r: readonly number[]) =>
        [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2] as const,
      [x, y] = mid(f.rect);
    let best = 1,
      least = Infinity;
    for (let k = 1; k < c.count * 0.85; k++) {
      const g = c.frames[k],
        q = c.pts[k] ?? [],
        [u, v] = mid(g.rect);
      let d =
        Math.hypot(x - u, y - v) +
        Math.hypot(...f.eye.map((e, j) => e - g.eye[j]));
      // Between films with only one person, compare the position of the hips too
      if (p.length === 9 && q.length === 9)
        d += 1.5 * Math.hypot(p[6] - q[6], p[7] - q[7], p[8] - q[8]);
      if (d < least) {
        least = d;
        best = k;
      }
    }
    return best;
  }
  /**
   * Starts returning the current pose to the neutral pose. from is how much it is moving (0 to 1)
   */
  private leave(sec: number, from: number) {
    this.phase = "leave";
    // If in the middle of laughing or being surprised, return to the usual face during a blink,
    // because the film starts with the usual face
    this.worn = (["lina", "mia"] as const).filter(
      (w) => this.mood[w] && !this.calm,
    );
    this.leaveSec = this.worn.length ? Math.max(sec, 0.12) : sec;
    this.leaving = this.left = from;
  }
  /**
   * Those whose face is to be restored on leaving. left is the value of leaving when the return
   * began
   */
  private worn: Who[] = [];
  private left = 1;
  private is(p: Phase) {
    return this.phase === p;
  }
  private until(f: () => boolean) {
    return new Promise<void>((r) => {
      const w = () => (f() ? r() : requestAnimationFrame(w));
      w();
    });
  }

  /**
   * Starts playing from frame skip. If sec is given, dissolves over that many seconds from the film
   * now playing
   */
  private play(c: Clip, to: ShotId, skip: number, from: ShotId, sec = 0) {
    this.join = sec ? this.keep(sec) : undefined;
    this.hopped = this.join && sec > 0.1 ? performance.now() : 0;
    // The start of the film and the neutral pose of the layered picture are in the same place.
    // Switch without blending (if the film started moving during a blend, the person would look
    // doubled)
    this.mixRig = 0;
    this.roomy = !!this.moor;
    for (const o of this.clips.values()) if (o !== c) o.stop();
    if (to !== this.shot) this.unwind();
    this.gone = this.faint;
    this.faint = 0;
    this.waiting = false;
    this.from = from;
    this.shot = to;
    this.clip = c;
    this.first = c === this.clips.get("intro_hero");
    this.thud = false;
    this.hold = 0;
    this.idx = -1;
    // If the boundary of a screen refresh coincides with that of a film frame, the same frame
    // repeats or one is skipped. Offset by 1/4 frame so that they do not coincide at either 60 or
    // 120 per second
    this.pos = skip + 0.25;
    this.rate = this.hopped ? 1.25 : 1;
    this.cutT = 0;
    this.wait = this.lag = 0;
    this.toRig = false;
    this.phase = c.failed ? "cut" : "play";
    if (c.failed) this.onplain();
  }

  /** The impact of landing. The shake of the screen and the ring spreading on the floor */
  private jolt = {
    t: 9,
    size: 0,
  };
  /** Whether this move has already landed */ private thud = false;
  /** Seconds to keep the film waiting on its first frame */ private hold = 0;

  /** Looks that way. dir is 1 for the right of the screen, -1 for the left */
  look(who: Who, dir: number) {
    if (this.phase === "idle" && !this.spin.on && !this.calm)
      this.life[who].look(dir);
  }
  // --- Grabbing and turning

  /**
   * Whether it can be turned. Where the environment cannot put out films frame by frame, it turns
   * only a little
   */
  get turnable() {
    return !this.calm && !this.turns.get(this.shot)?.failed;
  }
  /**
   * Grabs. If the assets are not there yet, goes to load them, and responds within the range the
   * layered picture can move until they come
   */
  grab() {
    if (
      this.calm ||
      this.missing ||
      (this.phase !== "idle" && this.phase !== "turn")
    )
      return false;
    const s = this.spin;
    if (!s.on) s.deg = s.vel = 0;
    s.goal = s.deg;
    s.on = s.held = true;
    s.rush = s.home = false;
    const t = this.turnOf(this.shot);
    void t.load(true).then(
      () => t.failed && this.onplain(),
      () => {},
    );
    return true;
  }
  drag(deg: number) {
    if (this.spin.held) this.spin.goal += deg;
  }
  /** Lets go. If there is momentum left, turns that much further and then returns to the front */
  release() {
    const s = this.spin;
    if (!s.held) return;
    s.held = false;
    s.goal = this.front(s.vel * 0.34);
    if (this.phase === "idle") s.home = true;
  }
  /** A full lap with just a press */
  async whirl(dir: number) {
    if (this.calm || this.missing || this.phase !== "idle" || this.spin.on)
      return;
    const t = this.turnOf(this.shot);
    try {
      await t.load();
    } catch {
      return;
    }
    // Where decoding is not possible, the frame 360 degrees ahead never comes
    if (t.failed) return this.onplain();
    if (this.phase === "idle" && !this.spin.on && this.turnOf(this.shot) === t)
      Object.assign(this.spin, {
        on: true,
        held: false,
        rush: false,
        home: false,
        deg: 0,
        vel: dir * 300,
        goal: t.loop ? dir * 360 : 0,
      });
  }
  /** Returns to the front in a hurry */
  private unspin() {
    const s = this.spin;
    s.held = false;
    s.rush = true;
    s.goal = this.front(0);
    if (this.phase === "idle") s.home = true;
  }
  /** Of the angles that count as the front, the one the current momentum arrives at */
  private front(ahead: number) {
    const t = this.turnOf(this.shot),
      s = this.spin;
    return t.ready && t.loop && this.phase === "turn"
      ? Math.round((s.deg + ahead) / 360) * 360
      : 0;
  }

  private turning(dt: number) {
    const s = this.spin;
    if (!s.on) return;
    const t = this.turnOf(this.shot),
      film = t.ready && !t.failed,
      out = this.phase === "idle" && !s.home;
    let goal = s.goal;
    const [lo, hi] = film ? (t.loop ? [-1e9, 1e9] : t.range) : [-7, 7];
    if (goal > hi) goal = hi + (goal - hi) * 0.12;
    else if (goal < lo) goal = lo + (goal - lo) * 0.12;
    if (s.held) {
      const v0 = s.deg;
      s.deg += (goal - s.deg) * (1 - Math.exp(-dt * 34));
      s.vel = mix(s.vel, (s.deg - v0) / Math.max(dt, 1e-3), 0.35);
    } else {
      const w = 2 * Math.PI * (s.rush ? 1.7 : 0.95),
        z = s.rush ? 0.94 : 0.84,
        n = Math.ceil(dt * 240),
        h = dt / n;
      for (let i = 0; i < n; i++) {
        s.vel += (w * w * (goal - s.deg) - 2 * w * z * s.vel) * h;
        s.deg += s.vel * h;
      }
    }
    const off = s.deg - (s.held ? 0 : s.goal);
    if (this.phase === "idle") {
      // Until it switches to the film, respond within the range the layered picture can move
      if (out && Math.abs(s.deg) > 7) {
        s.deg = Math.sign(s.deg) * 7;
        s.vel = clamp(s.vel, -300, 300);
      }
      this.camX = clamp(s.deg / 5, -1.4, 1.4);
      if (out && film && Math.abs(s.deg) > 1.2) {
        t.seek(t.index(s.deg));
        const hit = this.life.lina.gain <= 0.12 ? t.take() : undefined;
        if (hit) {
          this.show(hit.f, t.frames[hit.i], hit.i);
          this.phase = "turn";
          this.toRig = false;
          // Switch without blending. Blended, the hands and shoes would look doubled
          this.mixRig = 0;
        }
      } else if (!s.held && Math.abs(s.deg) < 0.05 && Math.abs(s.vel) < 0.5) {
        s.on = s.home = false;
        if (this.target !== this.shot) void this.next();
      }
    } else if (this.phase === "turn") {
      if (!film) {
        // Decoding is no longer possible. Return to the layered picture
        this.land(this.shot);
        Object.assign(s, { on: false, held: false, home: false });
        this.onplain();
        return;
      }
      const i = t.index(s.deg);
      if (i !== this.idx) t.seek(i);
      const hit = t.take();
      if (hit) this.show(hit.f, t.frames[hit.i], hit.i);
      // The background moves smoothly between frames too. When slow, only up to half a frame, so
      // that it does not stray too far from the person
      this.cam = t.view(
        s.deg,
        this.idx,
        Math.max(0.5, 0.75 * clamp((Math.abs(s.vel) - 20) / 60)),
      );
      // Once it is back near the front, the layered picture smoothly takes over the rest
      if (
        !s.held &&
        Math.abs(off) < 6.5 &&
        Math.abs(s.vel) < 110 &&
        Math.abs(this.angle(t, this.idx) - off) < 2.2
      ) {
        if (!this.rigOf(this.shot).ready) return;
        const v = s.vel;
        this.land(this.shot);
        this.mixRig = 1;
        s.deg = off;
        s.goal = 0;
        s.home = true;
        this.camX = off / 5;
        this.fling(v / 60);
      }
    }
  }
  private fling(v: number) {
    this.life.lina.fling(v);
    this.life.mia.fling(v);
  }
  /** The angle of a frame, in -180 to 180 */
  private angle(t: Turn, i: number) {
    const [a, b] = t.range,
      d = a + ((b - a) * i) / (t.loop ? t.count : t.count - 1);
    return d > 180 ? d - 360 : d;
  }

  private show(f: VideoFrame, at: Frame, i: number) {
    this.fig.upload(f);
    f.close();
    this.idx = i;
    this.cam = at;
    this.figRect = at.rect;
  }

  // --- Touching

  /** The number of times an expression has been asked for */
  private calls: Record<Who, number> = {
    lina: 0,
    mia: 0,
  };
  /** Changes the expression. With start, gives a startled shake */
  async react(who: Who, face: string | undefined, sec = 1.6, start = true) {
    const rig = this.rigOf(this.shot),
      n = ++this.calls[who];
    if (start) this.life[who].poke(Math.random() < 0.5 ? -1 : 1);
    // Without a face, she goes back to her usual one
    if (!face) {
      const worn = this.mood[who];
      if (worn) worn.until = 0;
      return;
    }
    await rig.face(who, face).catch(() => {});
    // If the next expression was asked for while loading, keep the face of the later line
    if (
      n !== this.calls[who] ||
      !rig.hasFace(who, face) ||
      rig !== this.rigs.get(this.shot)
    )
      return;
    // The picture is swapped while the eyes are shut in a blink. The face in between is not seen
    const wear = () =>
      (this.mood[who] = { face, until: performance.now() / 1000 + sec });
    if (this.calm || this.phase !== "idle") wear();
    else this.life[who].wink(wear);
  }
  /** Position and size of the face (screen px) */
  faceAt(
    who: Who = "lina",
    anytime = false,
  ): { x: number; y: number; r: number } | undefined {
    const rig = this.rigs.get(this.shot);
    if ((this.phase !== "idle" && !anytime) || !rig?.ready) return;
    const l = rig.meta.layers.find(
      (l) => l.who === who && /(^|-)(face|head)$/.test(l.name),
    );
    if (!l) return;
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight,
      c = this.comp,
      m = (i: number) => (l.rect[i] + l.rect[i + 2]) / 2;
    return {
      x: (((m(0) * c.s + c.ox) / this.aspect) * 0.5 + 0.5) * w,
      y: (0.5 - (m(1) * c.s + c.oy) * 0.5) * h,
      r: ((l.rect[3] - l.rect[1]) * c.s * h) / 4,
    };
  }

  /** Whether the person is at that point (roughly) */
  over(x: number, y: number, anytime = false) {
    const rig = this.rigs.get(this.shot);
    if ((this.phase !== "idle" && !anytime) || !rig?.ready) return false;
    const c = this.comp,
      px = (((x / this.canvas.clientWidth) * 2 - 1) * this.aspect - c.ox) / c.s,
      py = (1 - (y / this.canvas.clientHeight) * 2 - c.oy) / c.s;
    return rig.meta.layers.some(
      (l) =>
        !/rear$/.test(l.name) &&
        px > l.rect[0] &&
        px < l.rect[2] &&
        py > l.rect[1] &&
        py < l.rect[3],
    );
  }

  // --- Every frame

  private tick = (now: number) => {
    requestAnimationFrame(this.tick);
    // While at rest, 60 to 80 frames a second are enough. When hidden behind the text, and when
    // nobody is touching, reduce it further
    // While motion is stopped, the picture does not change once it has arrived and settled
    const rest =
      this.covered || (this.frozen && now - this.landed > 1500)
        ? 190
        : this.lazy
          ? 30
          : 9.5;
    if (
      this.phase === "idle" &&
      !this.spin.on &&
      !this.held &&
      now - this.last < rest
    ) {
      if (this.covered) this.onskip();
      return;
    }
    try {
      if (this.held) this.draw(1);
      else if (!this.manual) this.advance(now);
    } catch (e) {
      // Environments where the shaders do not work, and the like. Switch to the still picture
      this.phase = "loading";
      this.onfail();
      throw e;
    }
  };
  /** For testing. Advances by its own clock without relying on screen refreshes */
  manual = false;
  private clock = 1e5;
  step(ms: number) {
    this.clock += ms;
    this.advance(this.clock);
  }

  private advance(now: number) {
    if (this.phase === "loading") return;
    const gap = this.last ? now - this.last : 16,
      dt = Math.min(0.05, gap / 1000);
    this.last = now;
    this.measure(gap);
    this.resize();
    const c = this.clip;
    // Bring up the lighting the same way even where films cannot be decoded (cut)
    if (
      this.first &&
      (this.phase === "cut" || (this.phase === "play" && this.idx >= 0))
    )
      this.dawn += dt;
    if (this.phase === "play" && c) {
      const n = c.count - 1,
        on = this.target !== this.shot;
      // If the next destination is already decided, fast-forward to finish
      if (on)
        this.rate = this.back
          ? Math.max(0.2, this.rate - dt * 14)
          : Math.min(3, this.rate + dt * 9);
      // Wait on the first frame at the joint where it turns back, and until the bands have passed
      if (this.hold > 0) this.hold -= dt;
      else if (!this.join || this.hopped)
        this.pos += dt * c.head.fps * this.rate;
      const want = Math.min(n, Math.floor(this.pos)),
        hit = c.take(want);
      if (hit && hit.i <= this.idx) {
        // The decoder was taken away and is decoding again from the start. Skip what has already
        // been shown (showing it would look like rewinding)
        hit.f.close();
        this.wait = 0;
      } else if (hit) {
        this.show(hit.f, c.frames[hit.i], hit.i);
        this.pts = c.pts[hit.i] ?? this.pts;
        this.wait = 0;
      } else {
        // The browser reclaimed the decoder while in the background. Decode again from the start
        // and catch up
        if (!c.armed) c.arm();
        this.wait += dt;
        if (this.wait > 1.2) c.failed = true;
      }
      // Fast-forward runs at up to 180 frames a second, and falls behind even on a device that
      // has no trouble with normal playback. Count only at normal speed
      if (this.rate <= 1 && want - this.idx > 4) this.lag += dt;
      const land = c.head.land;
      if (land && !this.thud && this.idx >= land[0]) {
        this.thud = true;
        this.jolt = { t: 0, size: land[1] };
      }
      if (this.idx >= n) {
        c.stop();
        this.arrive();
      } else if (c.failed) {
        this.phase = "cut";
        this.cutT = 0.4;
        this.onplain();
      }
    } else if (this.phase === "cut" && c) {
      this.cutT = Math.min(1, this.cutT + dt / 0.7);
      const e = 1 - (1 - this.cutT) ** 3;
      this.idx = Math.round(e * (c.count - 1));
      this.cam = c.frames[this.idx];
      this.pts = c.pts[this.idx] ?? this.pts;
      if (this.cutT >= 1) {
        this.mixRig = 1;
        this.arrive();
      }
    }
    this.jolt.t += dt;
    if (this.join) this.join.t += dt;
    if (this.join && this.join.t >= this.join.sec) this.join = undefined;
    this.turning(dt);
    this.alive(now / 1000, dt);
    // The film is 60 frames a second. On a faster screen, do not redraw exactly the same picture
    // as before
    const what =
      this.phase === "play" && this.jolt.t > 0.7
        ? [
            this.idx,
            this.first && lamp(this.dawn),
            this.mixRig,
            this.join?.t,
            this.W,
            this.H,
            this.scroll,
            scrollY,
          ].join()
        : "";
    if ((!what || what !== this.drawn) && !this.missing) this.draw(now / 1000);
    this.drawn = what;
    // If a destination remains, start moving. Turning can end and things can fail in several
    // ways, so whatever slipped through is picked up here
    if (
      this.is("idle") &&
      this.target !== this.shot &&
      !this.moving &&
      !this.spin.on
    )
      void this.next();
    this.onframe(this);
  }
  private arrive() {
    // There is no picture of the place arrived at. Switch to waiting to load, so as not to fetch
    // every frame
    if (!this.rigOf(this.shot).ready) return this.recover();
    const c = this.clip;
    if (c && this.lag > (0.25 * c.count) / c.head.fps) this.ease();
    this.lag = 0;
    this.land(this.shot);
    this.stayed = 0;
    // Leave in the hair and clothes the momentum of the direction the camera came round in
    if (c && !this.first) {
      const a = axes(c.frames[0]).z,
        b = axes(c.frames[c.count - 1]).z;
      // The sway has mostly settled by the end of the film. Do not kick it again; leave only the
      // lingering trace
      this.fling(a[0] * b[2] - a[2] * b[0] > 0 ? 0.07 : -0.07);
    }
    if (this.first) {
      this.first = false;
      this.fling(0.2);
      if (this.target !== this.shot) void this.next();
      else void this.preload(this.shot);
    }
  }

  /** The motion while at rest. On leaving, returns quickly to the neutral pose */
  private alive(t: number, dt: number) {
    const s = this.spin,
      idle = this.phase === "idle",
      out = idle && s.on && !s.home,
      // Until the blend with the film is complete, hold the neutral pose without moving. Moving
      // first would make the outline look doubled
      free = idle && !out && this.mixRig >= 1;
    if (free) {
      const was = this.stayed;
      this.stayed += dt;
      // If they have already started speaking, keep the face of that line
      for (const [who, face, at, sec] of SHOTS[this.shot].greet ?? [])
        if (was < at && this.stayed >= at && !this.mood[who])
          void this.react(who, face, sec, false);
    }
    let left = 1;
    if (this.phase === "leave") {
      const now = Math.max(0, this.leaving - dt / this.leaveSec);
      left = this.leaving > 0 ? smooth(now) / smooth(this.leaving) : 0;
      this.leaving = now;
    } else if (out) left = Math.exp(-dt / 0.028);
    if (this.phase !== "cut")
      this.mixRig = this.toRig
        ? Math.min(1, this.mixRig + dt / 0.14)
        : Math.max(0, this.mixRig - dt / 0.07);
    const seen = this.calm ? 0 : clamp(1 - (t - this.ptrT - 4) / 1.5),
      f = this.faceAt("lina", true) ?? this.faceAt("mia", true),
      face = f
        ? [
            (f.x / this.canvas.clientWidth) * 2 - 1,
            1 - (f.y / this.canvas.clientHeight) * 2,
          ]
        : [0, 0];
    for (const w of ["lina", "mia"] as const) {
      const L = this.life[w];
      this.lips[w] = this.mouth[w].step(dt);
      if (free && this.calm) {
        // While stopped, keep the pose and the strength of the motion. Set back to 0, it would
        // jump to the neutral pose the moment it moves again
        if (!this.frozen) {
          L.gain = 0;
          L.still(dt);
        }
      } else if (free) {
        L.gain = Math.min(1, L.gain + dt / 0.6);
        L.step(
          dt,
          [(this.ptr[0] - face[0]) * 1.25, (this.ptr[1] - face[1]) * 1.1],
          seen,
          this.hover.v,
        );
      } else {
        L.gain *= left;
        L.rest(left);
      }
    }
    if (!(this.frozen && free))
      this.hover.step(
        dt,
        this.afloat(),
        (SHOTS[this.shot].float || SHOTS[this.from].float) ?? 0,
      );
    // Even when nobody is touching, the camera drifts slightly, as if hand-held.
    // While stopped, it stops right there. Returning to the front at the reduced drawing rate
    // would look like a jerky slide lasting several seconds
    if (!(this.frozen && free)) {
      this.drift +=
        ((free && !this.calm ? 1 : 0) - this.drift) *
        (1 - Math.exp(-dt * (idle ? 0.8 : 20)));
      const on = free ? seen * smooth(this.life.lina.gain) : 0,
        k = 1 - Math.exp(-dt * (idle ? 3.2 : 26)),
        dx =
          (Math.sin(t * 0.43) * 0.07 + Math.sin(t * 0.29 + 1.7) * 0.04) *
          this.drift,
        dy =
          (Math.sin(t * 0.37 + 0.6) * 0.05 + Math.sin(t * 0.23) * 0.03) *
          this.drift;
      this.zoom +=
        (Math.sin(t * 0.33 + 2.1) * 0.011 * this.drift - this.zoom) * k;
      if (!(idle && s.on))
        this.camX += (-this.ptr[0] * 0.62 * on + dx - this.camX) * k;
      this.camY +=
        (this.ptr[1] * 0.42 * on + dy - this.camY) *
        (out ? 1 - Math.exp(-dt * 14) : k);
    }
    this.follow +=
      ((free && !s.on ? 0.75 : 0) - this.follow) * (1 - Math.exp(-dt * 7));
    this.around +=
      ((this.phase === "turn" ? 1 : 0) - this.around) * (1 - Math.exp(-dt * 7));
    this.faint = clamp(this.faint + ((this.waiting ? 1 : -1) * dt) / 0.2);
    this.ink = Math.min(1, this.ink + dt / 0.5);
    this.dolly +=
      ((idle || this.phase === "turn" ? (this.calm ? 0 : this.scroll) : 0) -
        this.dolly) *
      (1 - Math.exp(-dt * 9));
    const wide = this.side() && idle,
      side = SHOTS[this.shot].wide.ox > 0 ? 0 : 1;
    for (const i of [0, 1])
      this.quiet[i] +=
        ((wide && i === side ? 1 : 0) - this.quiet[i]) *
        (1 - Math.exp(-dt * 6));
  }

  /** In a shot sitting afloat in the air, how much to keep afloat now (0 to 1) */
  private afloat() {
    const here = !!SHOTS[this.shot].float,
      c = this.clip;
    if (this.calm) return 0;
    if (this.phase !== "play" || !c) return +here;
    const p = this.idx / Math.max(1, c.count - 1);
    // Fades out once it leaves, and starts a little before arriving
    return +(here && p > 0.62);
  }

  /**
   * Every 90 frames, looks at the median duration of a frame, and if it is slow, draws more
   * coarsely.
   * If coarser does not make it faster (held to 30 frames a second to save power, or the CPU is
   * choked), puts it back and does not change it again.
   * If there is headroom for a while, tries once to go finer again
   */
  private measure(gap: number) {
    if (gap > 250 || this.settled) return; // Such as after being away from the tab
    // While drawing less often on purpose, it is not the device being slow
    if (this.frozen || this.covered || this.lazy) {
      this.gaps = [];
      return;
    }
    this.gaps.push(gap);
    if (this.gaps.length < 90) return;
    const mid = this.gaps.sort((a, b) => a - b)[45],
      was = this.tuned;
    this.gaps = [];
    this.tuned = undefined;
    if (was) {
      if (this.res < was.res ? mid > was.mid * 0.88 : mid > 20) {
        this.res = was.res;
        this.settled = true;
      }
      return;
    }
    let to = this.res;
    if (mid > 23)
      to = Math.max(0.5, this.res * 0.64); // Small steps cannot beat the 16.7ms refresh
    else if (mid < 18 && this.res < 1 && ++this.easy >= 5)
      to = Math.min(1, this.res * 1.25);
    if (to === this.res) return;
    this.tuned = { res: this.res, mid };
    this.res = to;
    this.easy = 0;
  }

  private resize() {
    const area = this.canvas.clientWidth * this.canvas.clientHeight,
      dpr =
        Math.min(
          devicePixelRatio || 1,
          2,
          Math.sqrt(LIMIT / Math.max(1, area)),
        ) * this.res,
      w = Math.round(this.canvas.clientWidth * dpr),
      h = Math.round(this.canvas.clientHeight * dpr);
    if (w !== this.W || h !== this.H) {
      this.W = this.canvas.width = w;
      this.H = this.canvas.height = h;
      this.aspect = w / Math.max(1, h);
      this.columns = {};
    }
  }

  private faces(t: number) {
    const o: Partial<Record<Who, string>> = {};
    for (const w of ["lina", "mia"] as const) {
      const m = this.mood[w];
      if (!m) continue;
      o[w] = m.face;
      if (t < m.until || m.ending) continue;
      m.ending = true;
      const off = () => {
        if (this.mood[w] === m) delete this.mood[w];
      };
      if (this.calm || this.phase !== "idle") off();
      else this.life[w].wink(off);
    }
    return o;
  }

  /**
   * Blinking and mouth movement. There is no blinking while the eyes are shut in a smile, or rolled
   * back to the whites
   */
  private patches(): Patches {
    const o: Record<string, Patches[string]> = {},
      gone =
        this.phase === "leave"
          ? 1 - this.leaving / Math.max(1e-3, this.left)
          : 0;
    for (const w of ["lina", "mia"] as const) {
      const away = gone > 0 && this.worn.includes(w);
      if (away && gone >= 0.5) delete this.mood[w];
      const b = this.fix
        ? (this.fix.blink ?? 0)
        : /^(joy|shiro)$/.test(this.mood[w]?.face ?? "")
          ? 0
          : away
            ? Math.min(1, Math.sin(Math.PI * Math.min(1, gone)) * 1.25)
            : this.life[w].blink;
      // The mouth pictures were shot to match the usual face. Laid over while Lina's expression
      // is changed, there would seem to be two mouths
      o[w] = [
        ...lids(b),
        ...(w === "lina" && this.mood[w] ? [] : (this.lips[w] ?? [])),
      ];
    }
    return o;
  }

  /** The left edge of the text, measured once for each size of the screen */
  private margin(id: ShotId) {
    const x = this.columns[id] ?? this.column(id);
    this.columns[id] = x;
    return x;
  }

  /**
   * How it is placed on the screen. In landscape it is moved to the side away from the text; in
   * portrait it stands above
   */
  place(id: ShotId): Comp {
    const { wide: w, tall, reach } = SHOTS[id],
      a = this.aspect,
      /**
       * Slides her until the hand she holds out ends at that point, and makes her smaller only if
       * more than the ends of her hair would run off the left edge
       */
      hold = (s: number, ox: number, right: number) => {
        if (!reach) return { s, ox };
        const [l, r] = reach,
          to = Math.min(s, (right + a + 0.06) / (r - l));
        return { s: to, ox: Math.min(ox, right - r * to) };
      };
    if (!this.side()) {
      // On short phones, the top bar takes up a larger share. Shots where the head would hide
      // behind the bar are lowered by that much
      const bar = tall.clear
        ? 120 * Math.max(0, 1 / this.canvas.clientHeight - 1 / 844)
        : 0;
      return {
        ...hold(tall.s, tall.ox, a - 0.03),
        oy: tall.oy - bar - 2 * this.sunk(id),
      };
    }
    // In a window close to square, make it smaller with the feet kept level and move it to the
    // edge, so that it does not sit on the text. On a wide screen, do not push it too far
    const k = Math.min(1, a / 1.55),
      // On a phone held sideways, the top bar (56px) takes a seventh of the height instead of a
      // twentieth. Fit the shot into the rest, and keep a little more away from the text
      low = this.flowing(),
      fit = low ? clamp((1 - 56 / this.canvas.clientHeight) / 0.95) : 1,
      text = reach ? this.margin(id) : Infinity,
      { s, ox } = hold(
        w.s * k * fit,
        (w.ox * Math.min(a, 1.95)) / 1.78 +
          Math.sign(w.ox) * (1 - k) * 0.12 * a,
        (((text - (low ? 56 : 24)) / this.canvas.clientWidth) * 2 - 1) * a,
      );
    return { s, ox, oy: (1 + w.oy) * (s / w.s) - 1 };
  }

  /**
   * The large name floating squarely facing the screen. Placed with the orientation and size that
   * make it fall where the text specified, as seen from the camera of the resting pose
   */
  private plate(id: ShotId, show: number, alpha: number, cam?: Cam): Sign[] {
    const p = this.plates[id],
      t = SHOTS[id].title;
    if (!p || !t || !this.rigs.get(id)?.ready || show <= 0 || alpha <= 0)
      return [];
    // Have it follow the viewpoint almost all the way. Left in place, it would overlap the small
    // lettering just above and below
    const c = cam ? mixCam(this.rest(id), cam, this.follow) : this.rest(id),
      { x, y, z } = axes(c),
      k = t.dist * Math.tan((c.fov * RAD) / 2),
      at = this.place(id);
    // The push in and pull out is not applied to the name, because its left edge would look out
    // of line with the lettering just below
    if (cam) {
      at.s *= 1 + this.dolly * 0.09 + this.zoom;
      at.oy += this.dolly * 0.09;
    }
    const X = ((p.x * this.aspect - at.ox) / at.s) * k,
      Y = ((p.y - at.oy) / at.s) * k,
      o = [0, 1, 2].map(
        (i) => c.eye[i] - z[i] * t.dist + x[i] * X + y[i] * Y,
      ) as unknown as V3;
    return t.parts.map((q, i) => ({
      key: q.key,
      color: q.color,
      dot: q.dot,
      o,
      r: x,
      u: y,
      size: (p.size / at.s) * k,
      center: false,
      flat: true,
      show: clamp(show * 1.35 - i * 0.35),
      alpha,
    }));
  }

  /**
   * The height at which the feet touch the floor. The bottom of the screen is 0 and the top 1.
   * Negative if they are not in view
   */
  private ground(cam: Cam) {
    const m = viewProj(cam, this.comp, this.aspect),
      q = this.pts;
    let sum = 0,
      n = 0;
    for (let i = 0; i + 8 < q.length; i += 9)
      for (const k of [0, 3]) {
        const x = q[i + k],
          z = q[i + k + 2];
        sum +=
          (m[1] * x + m[9] * z + m[13]) /
          Math.max(0.05, m[3] * x + m[11] * z + m[15]);
        n++;
      }
    return n ? 0.5 + sum / n / 2 : -1;
  }

  /**
   * How far sideways and vertically the plane carrying the text appears shifted on screen under the
   * current camera (px). The text is moved too, as if it were on the same plane as the large name
   */
  sway: readonly [number, number] = [0, 0];
  private tilt(cam: Cam): readonly [number, number] {
    if (this.phase !== "idle" || this.spin.on || !this.follow) return [0, 0];
    const c = mixCam(this.rest(this.shot), cam, this.follow),
      { x, y, z } = axes(c),
      at = this.place(this.shot),
      k = 2.05 * Math.tan((c.fov * RAD) / 2),
      px =
        SHOTS[this.shot].wide.ox > 0 ? -0.9 * this.aspect : 0.1 * this.aspect,
      X = ((px - at.ox) / at.s) * k,
      Y = ((0.1 - at.oy) / at.s) * k,
      o = [0, 1, 2].map((i) => c.eye[i] - z[i] * 2.05 + x[i] * X + y[i] * Y),
      m = viewProj(cam, at, this.aspect),
      w = m[3] * o[0] + m[7] * o[1] + m[11] * o[2] + m[15],
      u = (m[0] * o[0] + m[4] * o[1] + m[8] * o[2] + m[12]) / w,
      v = (m[1] * o[0] + m[5] * o[1] + m[9] * o[2] + m[13]) / w;
    return [
      ((u - px / this.aspect) / 2) * this.canvas.clientWidth,
      (-(v - 0.1) / 2) * this.canvas.clientHeight,
    ];
  }

  /**
   * For fast-moving frames, returns the camera split into several for the time the shutter is open
   * (the same length as the blur of the filmed person). at(s) is the camera s frames from now
   */
  private shutter(at: (s: number) => Cam): { cams: Cam[]; fine: boolean } {
    const a = at(-1),
      b = at(1),
      slide =
        Math.hypot(
          a.eye[0] - b.eye[0],
          a.eye[1] - b.eye[1],
          a.eye[2] - b.eye[2],
        ) / 3,
      turn = Math.acos(clamp(dot(axes(a).z, axes(b).z), -1, 1)) + slide,
      px =
        ((turn / 4 / (at(0).fov * RAD)) * this.H) /
        (this.W / this.canvas.clientWidth || 1),
      weak = this.res < 1,
      // Frames with only a little blur are drawn without lowering the fineness. Lowering it would
      // make the lettering in the background go soft for just one frame
      few = Math.max(4, Math.ceil(px / 2.5)),
      fine = !weak && px < 18 && this.W * this.H * few < 3e7,
      // With wide spacing, the edges of the lights and painted bands look like several stripes.
      // Slow devices limit the number
      m =
        px < (fine ? 1.5 : 5)
          ? 1
          : fine
            ? few
            : Math.min(weak ? 7 : 16, Math.ceil(px / 3.5));
    return {
      fine,
      cams: Array.from({ length: m }, (_, k) =>
        at(m === 1 ? 0 : ((k + 0.5) / m - 0.5) * 0.5),
      ),
    };
  }
  /**
   * The hips by which the old and the new picture are laid over each other, and the point between
   * them for the progress t. A picture can show two people, so the two hips that are nearest to
   * each other are taken: they belong to the same person
   */
  private hips(a: readonly number[], b: readonly number[], t: number) {
    const all = (pts: readonly number[]) =>
      Array.from(
        { length: Math.floor(pts.length / 9) },
        (_, i): V3 => [pts[i * 9 + 6], pts[i * 9 + 7], pts[i * 9 + 8]],
      );
    let least = Infinity,
      best: { from: V3; to: V3; at: V3 } | undefined;
    for (const from of all(a))
      for (const to of all(b)) {
        const d = Math.hypot(...sub(from, to));
        if (d < least) {
          least = d;
          best = { from, to, at: mix3(from, to, t) };
        }
      }
    return best;
  }
  /**
   * Re-places rect, a picture that camera a took of a person whose hips are at hip, to where and as
   * large as camera b would see the person with the hips at the point at. Measured by how the hips
   * and one point above them appear (half the screen height is 1)
   */
  private recast(
    rect: readonly number[],
    hip: V3,
    a: Cam,
    at: V3,
    b: Cam,
  ): readonly number[] {
    const see = (c: Cam, [x, y, z]: V3) => {
        const m = viewProj(c, { s: 1, ox: 0, oy: 0 }, 1),
          spot = (up: number) => {
            const w = Math.max(
              0.12,
              m[3] * x + m[7] * (y + up) + m[11] * z + m[15],
            );
            return [0, 1].map(
              (k) =>
                (m[k] * x + m[4 + k] * (y + up) + m[8 + k] * z + m[12 + k]) / w,
            );
          },
          [lo, hi] = [spot(0), spot(0.35)];
        return { lo, size: Math.hypot(hi[0] - lo[0], hi[1] - lo[1]) };
      },
      p = see(a, hip),
      q = see(b, at),
      k = clamp(q.size / Math.max(1e-3, p.size), 0.3, 3.3);
    return rect.map((v, i) => q.lo[i % 2] + (v - p.lo[i % 2]) * k);
  }

  private draw(t: number) {
    const gl = this.gl,
      c = this.clip;
    if (!this.cam || gl.isContextLost()) return;
    const moving = (this.phase === "play" || this.phase === "cut") && !!c,
      i = Math.max(0, this.idx),
      p = moving ? clamp(i / (c.count - 1)) : 1;
    // Move the sideways movement within the screen at the same progress as the camera
    const e = moving ? (c.head.prog?.[i] ?? smooth(p / 0.72)) : 1,
      A = SHOTS[this.from],
      B = SHOTS[this.shot];
    let look = mixLook(A.look, B.look, clamp(e));
    // While grabbed and turned, show the light tubes that are switched off too
    look.tubes = mix(look.tubes, 1, this.around);
    let lit = 1;
    const intro = this.first && moving;
    if (intro) {
      lit = lamp(this.dawn);
      // Show the painted band together with the light, so that the first picture has both the
      // face and the orange
      look.bandShow = smooth(p / 0.12);
      look.poolGain *= lit;
      look.grid *= 0.25 + lit * 0.75;
      look.bg = mix3(DARK, look.bg, lit);
      look.lit = mix3(DARK, look.lit, lit);
    }
    // Report it when the opening is cut short too. Otherwise the mark stays on top of Lina's face
    this.onlamp(lit);
    const ca = this.place(this.from),
      cb = this.place(this.shot),
      join = this.join,
      jt = join ? smooth(join.t / join.sec) : 1;
    this.comp = {
      s: mix(ca.s, cb.s, e) * (1 + this.dolly * 0.09 + this.zoom),
      ox: mix(ca.ox, cb.ox, e),
      oy: mix(ca.oy, cb.oy, e) + this.dolly * 0.09,
    };
    // On a portrait screen, a move with a place worth showing in between goes through it
    const path =
      moving && this.phase === "play" && !this.side()
        ? TALL[`${this.from}_${this.shot}`]
        : undefined;
    if (path) {
      const bar = 120 * Math.max(0, 1 / this.canvas.clientHeight - 1 / 844),
        a = 2 * this.sunk(this.from),
        b = 2 * this.sunk(this.shot),
        [s, ox, oy] = glide(
          [
            [path.from, ca.s, ca.ox, ca.oy + a],
            ...((!this.roomy && path.swipe) || path.keys).map(
              ([q, s, ox, oy]) => [q, s, ox, oy - bar],
            ),
            [path.to, cb.s, cb.ox, cb.oy + b],
          ],
          p,
        );
      // When scrolling by finger, the amount by which the start of the section is still below is
      // added separately. Mixed into the points to pass through, its momentum would overshoot and
      // the head would hide behind the top bar
      this.comp = { s, ox, oy: oy - mix(a, b, smooth((p - 0.02) / 0.15)) };
      // The ring cannot be seen on the painted band, so only the tick marks would be left behind
      // on the floor
      look.ring = 0;
    }
    if (join) {
      for (const k of ["s", "ox", "oy"] as const)
        this.comp[k] = mix(join.comp[k], this.comp[k], jt);
      look = mixLook(join.look, look, jt);
    }
    this.scene = look;

    // The impact of landing
    const j = this.jolt,
      jk = j.t < 0.7 ? j.size : 0;
    if (jk) {
      const k = jk * Math.exp(-j.t * 9);
      this.comp.ox += Math.sin(j.t * 95) * 0.02 * k;
      this.comp.oy += Math.cos(j.t * 78) * 0.028 * k;
    }
    this.stage.pulse = [
      this.pts[6] ?? 0,
      this.pts[8] ?? 0,
      0.25 + j.t * 5.5,
      jk * (1 - j.t / 0.7) ** 2,
    ];

    const rigged = this.phase === "idle" || this.phase === "leave",
      soft = B.soft;
    const own: Cam = rigged
        ? orbit(
            this.cam,
            -this.camX * (this.spin.on ? 1 : (soft?.camX ?? 1)) * 5 * RAD,
            this.camY * 4 * RAD,
          )
        : this.cam,
      /** The camera s frames from now */ aim = (s: number): Cam => {
        const f =
            this.phase === "play" && c && this.idx >= 0 ? c.frames : undefined,
          v =
            f && s
              ? mixCam(
                  own,
                  f[clamp(this.idx + Math.sign(s), 0, f.length - 1)],
                  Math.abs(s),
                )
              : own;
        return join
          ? swing(join.cam, v, smooth((join.t + s / 60) / join.sec))
          : v;
      },
      cam = aim(0);
    this.sway = this.tilt(cam);

    let signs: Sign[] = [];
    const tall = !this.side(),
      away = this.from !== this.shot && p < 1;
    // After a jump, the lettering of the departed section is not put out. The lettering shown in
    // the previous film is dissolved away (join)
    if (away && !this.hopped) {
      signs.push(
        ...this.plate(this.from, 1, (1 - this.gone) * (1 - smooth(p / 0.16))),
      );
      for (const s of A.signs)
        if (!s.spin && !(path && /^d\d/.test(s.key)))
          signs.push({
            ...s,
            ...(tall && s.tall),
            show: 1,
            alpha: s.alpha * (1 - smooth(p / (s.onBand ? 0.14 : 0.35))),
          });
    }
    const still = !away && !intro;
    for (const s of B.signs) {
      if (path && /^d\d/.test(s.key)) continue;
      if (s.spin) {
        if (this.around > 0.01)
          signs.push({ ...s, show: 1, alpha: s.alpha * this.around });
        continue;
      }
      signs.push({
        ...s,
        ...(tall && s.tall),
        show: still
          ? 1
          : smooth((p - (s.onBand ? 0.5 : 0.3)) / (s.onBand ? 0.35 : 0.5)),
      });
    }
    signs.push(
      ...this.plate(
        this.shot,
        still
          ? smooth(this.ink)
          : intro
            ? smooth((p - 0.16) / 0.4)
            : smooth((p - 0.34) / 0.42),
        1 - this.faint,
        rigged ? cam : undefined,
      ),
    );
    if (join) signs = mixSigns(join.signs, signs, jt);
    this.stage.signs = signs;
    this.stage.quiet = this.quiet;

    // In a shot sitting afloat in the air, only the person rises and falls slowly. The same
    // height and tilt for both the layered picture and the film
    const lift = this.fix ? (this.fix.hover ?? 0) : this.hover.y,
      unit =
        Math.hypot(...[0, 1, 2].map((i) => cam.eye[i] - cam.target[i])) *
        Math.tan((cam.fov * RAD) / 2),
      seat = lift
        ? this.rigs.get(SHOTS[this.shot].float ? this.shot : this.from)?.meta
            ?.full
        : undefined;
    this.fig.hover = seat
      ? [
          (seat[0] + seat[2]) / 2,
          (seat[1] + seat[3]) / 2,
          lift / unit,
          this.fix ? 0 : this.hover.tilt,
        ]
      : [0, 0, 0, 0];

    // The shadow at the feet. The higher the feet rise, the larger and fainter. In a shot sitting
    // in the air it is darker, to make clear that they are afloat
    const shadow: [number, number, number, number][] = [],
      air = mix(A.float ? 1 : 0, B.float ? 1 : 0, clamp(e)),
      dark = 1 + air * 1.2;
    for (const [q, w] of [
      [this.pts, jt],
      ...(join ? [[join.pts, 1 - jt] as const] : []),
    ] as const)
      for (let i = 0; i + 8 < q.length; i += 9) {
        // The points are the ankles. The shade belongs under the whole shoe, so it goes towards the
        // toes, at right angles to the line between the feet (not while they are apart in a step)
        const dx = q[i + 3] - q[i],
          dz = q[i + 5] - q[i + 2],
          far = Math.hypot(dx, dz) || 1,
          toe = (0.085 * clamp((0.34 - far) / 0.14)) / far;
        for (const k of [0, 3]) {
          const y = Math.max(0, q[i + k + 1] + lift - 0.09);
          shadow.push([
            q[i + k] - dz * toe,
            q[i + k + 2] + dx * toe,
            0.18 + y,
            0.85 * Math.exp(-y * 6) * dark * w,
          ]);
        }
        shadow.push([
          q[i + 6],
          q[i + 8],
          0.5,
          (0.35 * Math.exp(-(q[i + 7] + lift) * 1.2) + 0.1) * dark * w,
        ]);
      }

    const z = axes(cam).z;
    this.view.yaw = Math.atan2(z[0], z[2]) / RAD;
    this.view.pitch = Math.asin(z[1]) / RAD;

    gl.viewport(0, 0, this.W, this.H);
    const { cams, fine } =
      join || (this.phase === "play" && this.idx >= 0)
        ? this.shutter(aim)
        : { cams: [cam], fine: true };
    const paint = (v: Cam, comp: Comp, w: number, h: number) =>
      this.stage.draw(
        viewProj(v, comp, this.aspect),
        v.eye,
        look,
        t,
        w,
        h,
        intro ? smooth(p / 0.6) : 1,
        shadow,
      );
    if (!this.warmed) {
      this.warmed = true;
      this.stage.warm(this.W, this.H, (_, w, h) => paint(cam, this.comp, w, h));
    }
    if (cams.length > 1)
      this.stage.smear(cams.length, this.W, this.H, fine, (k, w, h) => {
        // Shift each one slightly within a pixel, which also smooths the jagged edges
        const { s, ox, oy } = this.comp,
          dx = ((k * 0.618 + 0.3) % 1) - 0.5,
          dy = (k + 0.5) / cams.length - 0.5;
        paint(
          cams[k],
          { s, ox: ox + (dx * 2 * this.aspect) / w, oy: oy + (dy * 2) / h },
          w,
          h,
        );
      });
    else paint(cams[0], this.comp, this.W, this.H);

    // Values passed to the layered picture. Decided just once a frame (repeating the damping for
    // each part would put the parts out of step)
    const pose = (id: ShotId) => {
      const soft = SHOTS[id].soft ?? {},
        of = (who: Who) => {
          const v: Record<string, number> = this.fix
            ? { ...this.fix }
            : { ...this.life[who].p, camX: this.camX, camY: this.camY };
          for (const k in soft)
            if (v[k] !== undefined && !(k === "camX" && this.spin.on))
              v[k] *= soft[k];
          return v;
        },
        all: Record<string, Record<string, number>> = {
          lina: of("lina"),
          mia: of("mia"),
        };
      return (who: string) => all[who];
    };
    const lamplit = 0.06 + lit * 0.94;
    if (this.phase === "cut") {
      const a = this.rigs.get(this.from),
        b = this.rigs.get(this.shot);
      if (a?.ready && this.from !== this.shot)
        a.draw(
          this.comp,
          this.aspect,
          pose(this.from),
          1 - smooth(this.cutT / 0.3),
        );
      if (b?.ready)
        b.draw(
          this.comp,
          this.aspect,
          pose(this.shot),
          smooth((this.cutT - 0.5) / 0.4),
        );
      return;
    }
    // Blend the layered picture and the film with the one being headed for on top
    const id = this.phase === "play" ? this.from : this.shot,
      rig = this.rigs.get(id),
      // If the first frame of the film is not decoded yet, keep showing the layered picture.
      // Drawing nothing would make the person vanish for a moment
      k = !rig?.ready
        ? 0
        : this.phase === "play" && this.idx < 0 && !join
          ? 1
          : this.mixRig;
    if (rig) rig.hover = this.fig.hover;
    const faces = this.faces(t),
      hips = join && this.hips(join.pts, this.pts, jt),
      patches = this.patches(),
      film = (a: number) => {
        // Still breathing while grabbed and held still. Near the front, fade it out so that it
        // leads into the layered picture.
        // Decided by the angle alone (changing the formula between before and after letting go
        // would make it jump at the moment of release)
        const near = this.spin.deg - 360 * Math.round(this.spin.deg / 360),
          grab =
            this.phase === "turn"
              ? this.around * smooth((Math.abs(near) - 5) / 20)
              : 0;
        this.fig.warp = [
          (0.5 - 0.5 * Math.cos(t * 1.75)) * 0.0042 * grab,
          Math.sin(t * 0.9) * 0.003 * grab,
        ];
        this.fig.draw(
          hips
            ? this.recast(this.figRect, hips.to, own, hips.at, cam)
            : this.figRect,
          this.comp,
          this.aspect,
          a,
          lamplit,
        );
      },
      layers = (a: number) => {
        if (a > 0)
          rig!.draw(this.comp, this.aspect, pose(id), a, faces, patches);
      },
      /**
       * While dissolving from one to the other. The next picture is laid over with the previous one
       * left in place, and the previous one is faded out afterwards. Fading both at once would make
       * the person see-through
       */
      melted = () => {
        const old = hips
            ? this.recast(join!.rect, hips.from, join!.cam, hips.at, cam)
            : join!.rect,
          a = smooth(jt / 0.3);
        // The new picture is solid almost at once, and the old one fades away on top of it. With
        // both of them half gone, the band behind would shine through her
        if (rigged) layers(a);
        else film(a);
        this.fig.draw(
          old,
          this.comp,
          this.aspect,
          1 - smooth(jt),
          lamplit,
          true,
        );
      };
    // The shadow is made from whichever picture is seen more strongly. It is blurred, so while at
    // rest remaking it once every 3 frames is enough
    if (this.res > 0.45) {
      const fresh =
        this.phase !== "idle" || this.spin.on || ++this.count % 3 === 0;
      this.shade.draw(
        this.W,
        this.H,
        mix(0.5, 0.32, air) * lit,
        this.ground(cam),
        air,
        fresh,
        () =>
          join
            ? melted()
            : k >= 0.5
              ? rig!.draw(this.comp, this.aspect, pose(id))
              : film(1),
      );
    }
    if (join) return melted();
    if (this.toRig) {
      if (k < 1) film(1);
      layers(k);
    } else {
      if (k > 0) layers(1);
      film(1 - k);
    }
  }

  /** For testing. Stops and draws at frame i partway through a movement */
  async probe(a: string, b: ShotId, i: number) {
    const c = this.clipOf(a, b);
    await c.load();
    c.arm();
    this.held = true;
    this.first = a === "intro";
    this.from = ORDER.includes(a as ShotId) ? (a as ShotId) : b;
    this.shot = this.target = b;
    this.clip = c;
    this.phase = "play";
    this.idx = -1;
    this.mixRig = 0;
    this.toRig = false;
    this.quiet = [0, 0];
    this.resize();
    for (let t = 0; t < 400 && this.idx < i; t++) {
      const h = c.take(Math.min(i, this.idx + 1));
      if (h) {
        this.show(h.f, c.frames[h.i], h.i);
        this.pts = c.pts[h.i] ?? [];
      } else await sleep(4);
    }
    this.draw(1);
    return this.idx;
  }
}
