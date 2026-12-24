// Takes the pre-rendered "motion" out one frame at a time. A film has color (left) and alpha
// (right) side by side.
// Which frame is being shown is always known, so the background camera can be matched to the same
// frame.
import { type Cam, mixCam } from "./core";
import { open } from "./pack";

export interface Frame extends Cam {
  rect: readonly [number, number, number, number];
}
interface Head {
  codec: string;
  desc?: string;
  w: number;
  h: number;
  fps: number;
  key: string;
  size: number[];
  keys: number[];
  frames: number[][];
  pts?: number[][];
  /** How far the camera has progressed (it exceeds 1 when it overshoots). */ prog?: number[];
  /** Only for assets used for turning: the first and last angles. */ turn?: [
    number,
    number,
  ];
  /** The frame of the landing, and its strength. */ land?: [number, number];
  /**
   * The frame at which the text starts to appear. Without it, the text appears after the camera
   * slows down.
   */
  text?: number;
  /**
   * The frame to start from when jumping over from the middle of the previous film. Decoding can
   * start here on its own.
   */
  hop?: number;
}

const toFrame = (f: number[]): Frame => ({
  eye: [f[0], f[1], f[2]],
  target: [f[3], f[4], f[5]],
  up: [f[6], f[7], f[8]],
  fov: f[9],
  rect: [f[10], f[11], f[12], f[13]],
});

/** Whether this browser can decode the film frame by frame. */
export async function decodable(h: Pick<Head, "codec" | "w" | "h">) {
  if (
    typeof VideoDecoder === "undefined" ||
    typeof EncodedVideoChunk === "undefined"
  )
    return false;
  try {
    return !!(
      await VideoDecoder.isConfigSupported({
        codec: h.codec,
        codedWidth: h.w * 2,
        codedHeight: h.h,
      })
    ).supported;
  } catch {
    return false;
  }
}

/** The header information of one file, and its encoded data for each frame. */
class Reel {
  head!: Head;
  frames: Frame[] = [];
  pts: number[][] = [];
  ready = false;
  /** Cannot be decoded. No picture can be shown, but the camera motion can still be used. */
  failed = false;
  /** Once the GPU decoder has failed, decode on the CPU from then on. */
  protected soft = false;
  protected dec?: VideoDecoder;
  private data!: Uint8Array;
  private offs: number[] = [];
  private loading?: Promise<void>;
  private halt = new AbortController();

  constructor(readonly url: string) {}

  load(urgent = false): Promise<void> {
    this.loading ??= this.read(urgent).catch((e) => {
      this.loading = undefined;
      throw e;
    });
    return this.loading;
  }
  private async read(urgent: boolean) {
    this.halt = new AbortController();
    const { head, body } = await open<Head>(this.url, urgent, this.halt.signal);
    this.head = head;
    this.frames = head.frames.map(toFrame);
    this.pts = head.pts ?? [];
    this.data = body;
    let o = 0;
    for (const s of this.head.size) {
      this.offs.push(o);
      o += s;
    }
    this.failed = !(await decodable(this.head));
    this.ready = true;
  }

  /** Stops partway a prefetch that is no longer needed. */
  cancel() {
    if (!this.ready) this.halt.abort();
  }

  get count() {
    return this.head.size.length;
  }
  get armed() {
    return this.dec?.state === "configured";
  }

  protected start(
    output: (f: VideoFrame, i: number) => void,
    error: (e: DOMException) => void,
  ): VideoDecoder {
    const h = this.head;
    const dec = new VideoDecoder({
      output: (f) => output(f, Math.round((f.timestamp * h.fps) / 1e6)),
      error,
    });
    dec.configure({
      codec: h.codec,
      codedWidth: h.w * 2,
      codedHeight: h.h,
      optimizeForLatency: true,
      ...(this.soft
        ? { hardwareAcceleration: "prefer-software" as const }
        : {}),
      ...(h.desc
        ? { description: Uint8Array.from(atob(h.desc), (c) => c.charCodeAt(0)) }
        : {}),
    });
    this.dec = dec;
    return dec;
  }
  protected push(i: number) {
    const h = this.head;
    this.dec!.decode(
      new EncodedVideoChunk({
        type: h.keys.includes(i) ? "key" : "delta",
        timestamp: Math.round((i * 1e6) / h.fps),
        data: this.data.subarray(this.offs[i], this.offs[i] + h.size[i]),
      }),
    );
  }
  protected shut() {
    if (this.dec && this.dec.state !== "closed") this.dec.close();
    this.dec = undefined;
  }
}

/** The motion from one shot to another. It plays in order from the start. */
export class Clip extends Reel {
  private queue: { i: number; f: VideoFrame }[] = [];
  private fed = 0;
  private run = 0;

  /**
   * Decodes a few frames ahead, starting at key (a frame that can be decoded on its own), so that
   * it can start moving the moment it is pressed.
   */
  arm(key = 0) {
    if (!this.ready || this.failed) return;
    this.stop();
    const run = ++this.run;
    this.start(
      (f, i) => {
        if (run !== this.run) f.close();
        else this.queue.push({ i, f });
      },
      (e) => {
        if (run !== this.run) return;
        // The browser may reclaim the decoder while the tab is in the background. Nothing is
        // broken, so it is reopened the next time it is used
        if (e.name === "QuotaExceededError") this.stop();
        else if (this.soft) this.failed = true;
        else {
          this.soft = true;
          this.arm(key);
        }
      },
    );
    this.fed = key;
    this.feed(6);
  }

  /** Waits until the first frame is decoded. */
  async first() {
    for (let i = 0; i < 200 && !this.queue.length && !this.failed; i++)
      await new Promise((r) => setTimeout(r, 5));
  }

  /** The next frame to come out. Only looks at it, without taking it. */
  peek() {
    return this.queue[0]?.f;
  }

  /**
   * The frame to start from when jumping over from the middle of the previous film: around where
   * the camera starts to move.
   */
  get hop() {
    const p = this.head.prog;
    return (
      this.head.hop ??
      Math.min(
        Math.round(this.count * 0.35),
        Math.max(4, p?.findIndex((v) => v >= 0.12) ?? 4),
      )
    );
  }

  private feed(ahead: number) {
    const dec = this.dec;
    if (dec?.state !== "configured") return;
    while (
      this.fed < this.count &&
      this.queue.length + dec.decodeQueueSize < ahead
    ) {
      this.push(this.fed++);
      if (this.fed === this.count) void dec.flush().catch(() => {});
    }
  }

  /**
   * Advances decoding to the i-th frame and discards the frames before it. Used when starting
   * partway through.
   */
  async reach(i: number) {
    // Start from the frame before it that can be decoded on its own. If it has already gone past,
    // decode again
    const key = Math.max(0, ...this.head.keys.filter((k) => k <= i));
    if (!this.armed || this.fed < key || (this.queue[0]?.i ?? this.fed) > i)
      this.arm(key);
    for (let n = 0; n < 600 && !this.failed; n++) {
      while (this.queue.length && this.queue[0].i < i)
        this.queue.shift()!.f.close();
      if (!this.armed) this.arm(key);
      this.feed(8);
      if (this.queue.length) return;
      await new Promise((r) => setTimeout(r, 4));
    }
  }

  /** Returns the newest frame up to the want-th. The receiver closes it. */
  take(want: number): { i: number; f: VideoFrame } | undefined {
    let hit: { i: number; f: VideoFrame } | undefined;
    while (this.queue.length && this.queue[0].i <= want) {
      hit?.f.close();
      hit = this.queue.shift();
    }
    this.feed(8);
    return hit;
  }

  stop() {
    this.run++;
    for (const q of this.queue) q.f.close();
    this.queue = [];
    this.shut();
  }
}

/**
 * A full circle rendered around the pose of the section. The frame for the dragged angle is decoded
 * on the spot.
 */
export class Turn extends Reel {
  private want = -1;
  private goal = -1;
  private busy = false;
  /** Number of times decoding has failed. */ private miss = 0;
  /**
   * Increases every time it is closed, so that closing it ourselves is not counted as a failure.
   */
  private life = 0;
  private got?: { i: number; f: VideoFrame };

  /** The angle from one end to the other. */
  get range(): [number, number] {
    return this.head.turn ?? [0, 360];
  }
  get loop() {
    const [a, b] = this.range;
    return b - a > 359;
  }
  /** An angle counted in frame intervals. A fraction lies between one frame and the next. */
  at(deg: number) {
    const [a, b] = this.range;
    return ((deg - a) / (b - a)) * (this.loop ? this.count : this.count - 1);
  }
  /** Turns an angle into a frame number. */
  index(deg: number) {
    return this.wrap(Math.round(this.at(deg)));
  }
  private wrap(i: number) {
    const n = this.count;
    return this.loop ? ((i % n) + n) % n : Math.min(n - 1, Math.max(0, i));
  }
  /**
   * While the i-th frame is visible, moves the background camera smoothly to match the angle deg.
   * It may stray from that frame by up to slack frames.
   */
  view(deg: number, i: number, slack: number): Cam {
    const n = this.count,
      f = this.at(deg);
    let d = f - i;
    if (this.loop) d -= Math.round(d / n) * n;
    d = Math.max(-slack, Math.min(slack, d));
    return mixCam(
      this.frames[i],
      this.frames[this.wrap(i + Math.sign(d))],
      Math.abs(d),
    );
  }

  seek(i: number) {
    if (this.failed) return;
    this.want = i;
    if (!this.busy) void this.pump();
  }

  private async pump() {
    this.busy = true;
    const life = this.life;
    try {
      while (this.want >= 0) {
        const i = this.want;
        this.goal = i;
        if (!this.armed)
          this.start(
            (f, k) => {
              if (k !== this.goal) {
                f.close();
                return;
              }
              this.got?.f.close();
              this.got = { i: k, f };
            },
            (e) => {
              if (e.name === "QuotaExceededError") this.stop();
              else if (this.soft) this.failed = true;
              else this.soft = true;
            },
          );
        // Start from the frame before the wanted one that can be decoded on its own
        let k = i;
        while (k > 0 && !this.head.keys.includes(k)) k--;
        for (; k <= i; k++) this.push(k);
        // The decoder can go silent, so give it a deadline
        await Promise.race([
          this.dec!.flush(),
          new Promise((_, no) =>
            setTimeout(() => no(new Error("decode")), 1500),
          ),
        ]);
        if (this.want === i) this.want = -1;
      }
    } catch {
      this.want = -1;
      this.shut();
      if (life === this.life && ++this.miss > 2) this.failed = true;
    }
    this.busy = false;
  }

  take(): { i: number; f: VideoFrame } | undefined {
    const g = this.got;
    this.got = undefined;
    return g;
  }
  stop() {
    this.life++;
    this.want = -1;
    this.got?.f.close();
    this.got = undefined;
    this.shut();
  }
}
