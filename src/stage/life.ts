// Life while standing still. The gaze is followed with a lag in the order eyes, head, chest, and
// the hair and clothes sway behind on springs.

import { clamp, smooth } from "./gl/core";
import type { Params } from "./gl/rig";

/** A spring. It follows target with natural frequency hz and damping ratio z. */
class Spring {
  x = 0;
  v = 0;
  constructor(
    public hz: number,
    public z: number,
  ) {}
  step(target: number, dt: number) {
    const w = 2 * Math.PI * this.hz,
      n = Math.max(1, Math.ceil(dt * 240)),
      h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (w * w * (target - this.x) - 2 * this.z * w * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  set(x: number) {
    this.x = x;
    this.v = 0;
  }
}

/**
 * The rise, fall and tilt on an invisible cushion. It runs on a clock separate from the body's
 * movement (Life) and does not stop while a film is playing. Starting from 0 every time it stops
 * would make it look like riding on a board.
 */
export class Hover {
  /** The amount raised (m). */ y = 0;
  /** Tilt (radians). */ tilt = 0;
  /** The vertical speed (-1 to 1). The head and feet follow this with a lag. */ v = 0;
  /** The strength of floating. */ private k = 0;
  private t = 0;
  /** on is how strongly to float (0 to 1), amp is the range of the rise and fall (m). */
  step(dt: number, on: number, amp: number) {
    this.k += (on - this.k) * (1 - Math.exp(-dt / (on > this.k ? 0.2 : 0.09)));
    if (!on && this.k < 0.004) this.k = this.t = 0;
    this.t += dt;
    const w = (2 * Math.PI) / 4.3,
      t = this.t;
    this.y =
      (Math.sin(t * w) * 0.86 + Math.sin(t * w * 0.41) * 0.24) * amp * this.k;
    this.v = Math.cos(t * w) * this.k;
    this.tilt = Math.sin(t * w * 0.5 + 0.4) * 0.0085 * this.k;
  }
}
const noise = (t: number, s: number) =>
  Math.sin(t * 0.61 + s) * 0.5 +
  Math.sin(t * 1.07 + s * 2.3) * 0.3 +
  Math.sin(t * 0.29 + s * 4.1) * 0.4;

/**
 * Turns the depth of a blink (0 to 1) into the "half-closed" and "closed" pictures. Blending them
 * faintly would make the eyelids look see-through.
 */
export const lids = (b: number): readonly (readonly [string, number])[] =>
  b < 0.2 ? [] : b < 0.7 ? [["half", 1]] : [["closed", 1]];

/**
 * The mouth while talking. How it opens changes irregularly, and it closes during punctuation
 * pauses.
 */
export class Mouth {
  private t = 0;
  private spans: readonly (readonly [number, number])[] = [];
  private hold = 0;
  private shape = "";
  /**
   * The list of intervals (seconds) in which there is voice. Passing only a number makes it talk
   * for that long.
   */
  say(spans: number | readonly (readonly [number, number])[]) {
    this.spans = typeof spans === "number" ? [[0, spans]] : spans;
    this.t = this.hold = 0;
  }
  step(dt: number): readonly (readonly [string, number])[] {
    this.t += dt;
    this.hold -= dt;
    if (!this.spans.some(([a, b]) => this.t >= a && this.t < b))
      this.shape = "";
    else if (this.hold <= 0) {
      this.hold = 0.09 + Math.random() * 0.07;
      this.shape = !this.shape
        ? Math.random() < 0.5
          ? "a"
          : "o"
        : Math.random() < 0.5
          ? ""
          : this.shape === "a"
            ? "o"
            : "a";
    }
    return this.shape ? [[this.shape, 1]] : [];
  }
}

export class Life {
  readonly p: Params = {};
  /** How much the gaze and head can move. 0 is the neutral pose, 1 applies everything. */ gain = 0;
  /** Whether sitting while floating in the air. */ float = false;
  /** The depth of the blink. */ blink = 0;
  private eyeX = new Spring(9, 0.85);
  private eyeY = new Spring(9, 0.85);
  private yaw = new Spring(1.15, 0.82);
  private pitch = new Spring(1.25, 0.86);
  private chest = new Spring(0.62, 0.9);
  private hair = new Spring(2.0, 0.2);
  private tail = new Spring(1.25, 0.15);
  private cloth = new Spring(1.05, 0.18);
  /**
   * Below the knees, and the toes. They follow the body with a lag. Left and right sway
   * differently.
   */
  private legs = [new Spring(0.7, 0.24), new Spring(0.58, 0.2)];
  private toes = [new Spring(1.5, 0.3), new Spring(1.35, 0.3)];
  /**
   * The head, which stays behind when the body rises and comes up when it descends.
   */
  private nod = new Spring(1.2, 0.7);
  private nextBlink = 1.6;
  private blinkT = 9;
  private twice = false;
  /** What to do at the moment the eyes are fully closed (swapping the expression picture). */
  private shut: (() => void)[] = [];
  /** The direction of a quick glance, and the time until the eyes next jump. */
  private glance: [number, number] = [0, 0];
  private nextGlance = 1.2;
  private mark: [number, number] = [0, 0];
  /**
   * In the middle of looking that way. dir is 1 for the right of the screen and -1 for the left.
   */
  private aside?: {
    t: number;
    dir: number;
  };
  private seed: number;
  /** The seed of the noise, changed on every arrival. */ private dice = 0;
  /**
   * Time since taking this posture. All the noise starts from 0, so that the picture does not jump
   * at the moment of arrival.
   */
  private age = 0;
  /**
   * The phase of the breathing, and the length and depth of the current breath. They change a
   * little every time.
   */
  private breath = 0;
  private span = 2.7;
  private depth = 1.25;
  constructor(
    readonly who: string,
    readonly amount = 1,
  ) {
    this.seed = who === "mia" ? 7.3 : 1.9;
  }

  reset() {
    for (const s of [
      this.eyeX,
      this.eyeY,
      this.yaw,
      this.pitch,
      this.chest,
      this.hair,
      this.tail,
      this.cloth,
      ...this.legs,
      ...this.toes,
      this.nod,
    ])
      s.set(0);
    this.dice = Math.random() * 90;
    this.gain = this.age = this.breath = this.blink = 0;
    // The first breath after moving is short and deep. Mia's is delayed so that the two do not line
    // up when side by side
    this.span = this.who === "mia" ? 3.3 : 2.7;
    this.depth = 1.25;
    this.blinkT = 9;
    this.nextBlink = 1.1 + Math.random() * 1.8;
    this.shut = [];
    this.glance = [0, 0];
    this.mark = [0, 0];
    this.nextGlance = 0.9 + Math.random();
    this.aside = undefined;
    for (const k in this.p) this.p[k] = 0;
  }
  /** Blinks once from now, and calls shut when the eyes are fully closed. */
  wink(shut: () => void) {
    this.shut.push(shut);
    this.blinkT = 0;
    this.twice = false;
    this.nextBlink = 2 + Math.random() * 3;
  }
  /** Looks for a little while toward the one being spoken to. */
  look(dir: number) {
    this.aside = { t: 0, dir };
  }
  /** Jolts when touched. */
  poke(dir: number) {
    this.yaw.v += dir * 3;
    this.hair.v += dir * 6;
    this.tail.v += dir * 5;
    this.legs[0].v += 5;
    this.legs[1].v += 3;
  }

  /** With the momentum of stopping, only the hair and clothes flow on and come back. */
  fling(v: number) {
    this.hair.v += v * 7;
    this.tail.v += v * 7;
    this.cloth.v += v * 6;
  }

  /**
   * look is the direction of the cursor as seen from the face (right is +, up is +, roughly -1..1).
   * rise is the vertical speed while floating in the air.
   */
  step(dt: number, look: readonly [number, number], amp: number, rise = 0) {
    this.age += dt;
    const a = this.amount,
      s = this.seed,
      r = this.dice,
      t = this.age;
    // Start from 0 at the moment of arrival and gradually move into the normal noise
    const fade = Math.exp(-t * 0.4),
      from0 = (k: number, q: number) => noise(t * k, q) - noise(0, q) * fade,
      wave = (k: number, q: number) => Math.sin(t * k + q) - Math.sin(q) * fade;
    const wander = from0(1, s + r),
      wander2 = from0(0.9, s + r + 3);
    const lx = clamp(look[0] * amp, -1, 1),
      ly = clamp(look[1] * amp, -1, 1);
    // The eyes do not move smoothly. Now and then they jump elsewhere and stay there a while
    this.nextGlance -= dt;
    if (this.nextGlance <= 0) {
      this.glance =
        Math.random() < 0.35
          ? [0, 0]
          : [(Math.random() * 2 - 1) * 0.3, (Math.random() * 2 - 1) * 0.17];
      this.nextGlance = 0.8 + Math.random() * 1.8;
    }
    const g = this.aside;
    if (g) g.t += dt;
    const side = g
      ? smooth(g.t / 0.35) * (1 - smooth((g.t - 1.1) / 0.55)) * g.dir
      : 0;
    if (g && g.t > 2.4) this.aside = undefined;
    const calmEye = 1 - Math.min(1, Math.abs(amp)) * 0.55,
      gx = lx + this.glance[0] * calmEye + side * 0.62,
      gy = ly + this.glance[1] * calmEye;
    // A blink tends to coincide with a large eye movement
    if (Math.hypot(gx - this.mark[0], gy - this.mark[1]) > 0.5) {
      this.mark = [gx, gy];
      if (this.blinkT > 2 && Math.random() < 0.5) this.nextBlink = 0;
    }
    const yaw = this.yaw.step(-lx * 0.78 + wander * 0.32 - side * 0.3, dt),
      pitch = this.pitch.step(-ly * 0.6 + wander2 * 0.24, dt),
      chest = this.chest.step(-lx * 0.7 + wander * 0.22, dt);
    // The eyes return toward the center by as much as the head has turned that way
    const ex = this.eyeX.step(-gx - yaw * 0.55, dt),
      ey = this.eyeY.step(-gy * 0.85 - pitch * 0.45, dt);
    const sway = wave(0.5 + s * 0.012, r) * 0.6 + wave(0.31, r * 1.7) * 0.4;
    const roll = -yaw * 0.22 + sway * 0.16 + wander2 * 0.1;
    this.breath += dt / this.span;
    if (this.breath >= 1) {
      this.breath -= 1;
      this.span = 3.4 + Math.random() * 1.2;
      this.depth = 0.85 + Math.random() * 0.25;
    }
    const b0 = this.breath,
      breath =
        (b0 < 0.42 ? smooth(b0 / 0.42) : 1 - smooth((b0 - 0.42) / 0.58)) *
        this.depth;
    // The hair and clothes follow the positions of the head and chest with a lag. Sway them by the
    // difference that lag makes
    const k = smooth(this.gain) * a,
      hp = (yaw * 0.9 + roll * 0.9) * k,
      bp = (chest * 0.7 + sway * 0.55) * k,
      tp = hp * 0.8 + bp * 0.4;
    const hx = (this.hair.step(hp, dt) - hp) * 1.5,
      tx = (this.tail.step(tp, dt) - tp) * 1.7,
      cx = (this.cloth.step(bp, dt) - bp) * 1.6;
    this.nextBlink -= dt;
    this.blinkT += dt;
    if (this.nextBlink <= 0) {
      this.blinkT = 0;
      this.twice = Math.random() < 0.16 && !this.twice;
      this.nextBlink = this.twice ? 0.26 : 2.2 + Math.random() * 3.8;
    }
    this.lid();
    const breeze =
      Math.sin(t * 0.83) * 0.1 + Math.sin(t * (1.6 + s * 0.02)) * 0.05;
    const p = this.p;
    p.yaw = yaw * k;
    p.pitch = pitch * k;
    p.roll = roll * k;
    p.chest = chest * k;
    p.breath = breath;
    p.sway = sway * 0.8 * k;
    p.hairX = clamp(hx + breeze, -1.6, 1.6);
    p.tailX = clamp(tx + breeze * 1.5, -1.7, 1.7);
    p.clothX = clamp(cx + breeze * 1.2, -1.6, 1.6);
    p.gazeX = ex * k;
    p.gazeY = ey * k;
    if (this.float) this.dangle(t, dt, k, rise);
  }

  /**
   * On an invisible cushion. The head and everything below the knees sway behind the rise and fall.
   */
  private dangle(t: number, dt: number, k: number, v: number) {
    const p = this.p;
    p.pitch += this.nod.step(v * 0.34, dt) * k;
    // The legs sway behind the hips, and the right one lags even more than the left
    const [l, r] = this.legs.map((s, i) =>
        s.step(
          v * (0.55 - i * 0.12) +
            Math.sin(t * (0.53 - i * 0.09) - i * 1.1) * 0.35,
          dt,
        ),
      ),
      [a, b] = this.toes.map((s) => s.step(v * 0.3, dt));
    p.dangle = clamp(l, -1.6, 1.6) * k;
    p.dangle2 = clamp(r, -1.6, 1.6) * k;
    p.toe = clamp(a, -1.6, 1.6) * k;
    p.toe2 = clamp(b, -1.6, 1.6) * k;
  }

  private lid() {
    const b = this.blinkT;
    this.blink =
      b < 0.07 ? b / 0.07 : b < 0.11 ? 1 : b < 0.24 ? 1 - (b - 0.11) / 0.13 : 0;
    if (b < 0.075 || !this.shut.length) return;
    for (const f of this.shut) f();
    this.shut = [];
  }
  /** Only blinks, keeping the body still (when reduced motion is set). */
  still(dt: number) {
    this.nextBlink -= dt;
    this.blinkT += dt;
    if (this.nextBlink <= 0) {
      this.blinkT = 0;
      this.nextBlink = 3 + Math.random() * 4;
    }
    this.lid();
    for (const n in this.p) this.p[n] *= Math.exp(-dt * 6);
  }

  /**
   * Returns the current posture to the neutral pose before moving on to a film. k goes from 1 to 0.
   */
  rest(k: number) {
    for (const n in this.p) this.p[n] *= k;
    this.blink *= k;
  }
}
