/**
 * What the director of the stage (`src/stage/director.ts`) needs of a browser, for a test in Node:
 * a canvas whose WebGL2 draws nothing, the files of `public/stage/` in place of the network, and a
 * decoder that gives one empty frame for each chunk. The time is the fake time of Vitest.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { vi } from "vitest";

const PUBLIC = new URL("../../public/", import.meta.url);

/** How many times the clock may be read before it moves on. A loop that never waits reads it on and on. */
const READS = 20000;

/** An event target that keeps its listeners, so that a test can call them. */
function target() {
  const listeners: Record<string, ((event: object) => void)[]> = {};
  return {
    addEventListener: (type: string, run: (event: object) => void) => {
      listeners[type] ??= [];
      listeners[type].push(run);
    },
    removeEventListener: () => {},
    fire: (type: string) => {
      for (const run of listeners[type] ?? []) run({ preventDefault() {} });
    },
  };
}

/** A WebGL2 context that accepts every call and reports success. */
function fakeGl() {
  // A constant is its own name (see below)
  const calls: Record<string, (...args: unknown[]) => unknown> = {
    getProgramParameter: (_, name) => (name === "LINK_STATUS" ? true : 0),
    getShaderParameter: () => true,
    isContextLost: () => false,
    isVertexArray: () => true,
    getExtension: () => ({}),
  };
  return new Proxy(
    { drawingBufferWidth: 1440, drawingBufferHeight: 900 },
    {
      get: (own, name) =>
        Reflect.get(own, name) ??
        (typeof name !== "string"
          ? undefined
          : /^[A-Z0-9_]+$/.test(name)
            ? name
            : (calls[name] ??
              (name.startsWith("create") ? () => ({}) : () => undefined))),
    },
  );
}

/** Installs the browser with `vi.stubGlobal` and returns what a test can change in it. */
export function fakeBrowser() {
  const settings = {
    /** How long a file takes to arrive (ms). */
    delay: (_path: string) => 20,
    /** How long the first frame of a decoder takes, and each one after it (ms). */
    firstFrame: 4,
    nextFrame: 3,
    hidden: false,
    /** Whether a loop ran on without ever giving the page a turn. */
    frozen: false,
  };
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "performance", "Date"],
  });
  const clock = performance.now.bind(performance);
  let reads = 0,
    at = -1;
  vi.spyOn(performance, "now").mockImplementation(() => {
    const now = clock();
    reads = now === at ? reads + 1 : 0;
    at = now;
    if (reads > READS) {
      settings.frozen = true;
      throw new Error("The page would freeze here");
    }
    return now;
  });
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([]);
  // Every callback of a frame runs at the same time, with the promises settled in between
  const waiting: ((now: number) => void)[] = [];
  const draw = () => {
    for (const run of waiting.splice(0))
      setTimeout(() => run(performance.now()), 0);
    setTimeout(draw, 1000 / 60);
  };
  setTimeout(draw, 1000 / 60);

  class Frame {
    constructor(
      readonly timestamp: number,
      readonly displayWidth: number,
      readonly displayHeight: number,
    ) {}
    close() {}
  }
  class Decoder {
    static isConfigSupported = async () => ({ supported: true });
    state = "unconfigured";
    private size: [number, number] = [0, 0];
    private queue: { timestamp: number }[] = [];
    private flushed: (() => void)[] = [];
    private busy = false;
    private fresh = true;
    constructor(private init: { output: (frame: Frame) => void }) {}
    configure(config: { codedWidth: number; codedHeight: number }) {
      this.size = [config.codedWidth, config.codedHeight];
      this.state = "configured";
    }
    get decodeQueueSize() {
      return this.queue.length;
    }
    decode(chunk: { timestamp: number }) {
      this.queue.push(chunk);
      this.work();
    }
    flush() {
      return new Promise<void>((done) => {
        this.flushed.push(done);
        this.work();
      });
    }
    close() {
      this.state = "closed";
      this.queue = [];
    }
    private work() {
      if (this.busy) return;
      this.busy = true;
      const wait = this.fresh ? settings.firstFrame : settings.nextFrame;
      this.fresh = false;
      setTimeout(() => {
        this.busy = false;
        if (this.state !== "configured") return;
        const chunk = this.queue.shift();
        if (chunk) this.init.output(new Frame(chunk.timestamp, ...this.size));
        if (this.queue.length > 0) this.work();
        else for (const done of this.flushed.splice(0)) done();
      }, wait);
    }
  }

  const document = Object.assign(target(), {
    get hidden() {
      return settings.hidden;
    },
    visibilityState: "visible",
  });
  for (const [name, value] of Object.entries({
    window: globalThis,
    document,
    ...target(),
    innerWidth: 1440,
    innerHeight: 900,
    devicePixelRatio: 1,
    scrollY: 0,
    navigator: { hardwareConcurrency: 8 },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    linaStage: { set: "", films: ["", "@2"], version: "test" },
    requestAnimationFrame: (run: (now: number) => void) => waiting.push(run),
    VideoDecoder: Decoder,
    VideoFrame: Frame,
    EncodedVideoChunk: class {
      constructor(init: object) {
        Object.assign(this, init);
      }
    },
    createImageBitmap: async () => ({ width: 200, height: 200, close() {} }),
    // The files are unpacked at once, because real streams do not wait for the fake time
    Blob: class {
      constructor(private parts: Uint8Array[]) {}
      stream = () => ({ pipeThrough: () => gunzipSync(this.parts[0]) });
    },
    DecompressionStream: class {},
    Response: class {
      constructor(private bytes: Uint8Array) {}
      arrayBuffer = async () => Uint8Array.from(this.bytes).buffer;
    },
    fetch: (url: string, { signal }: { signal?: AbortSignal } = {}) =>
      new Promise((done, fail) => {
        const path = url.split("?")[0];
        const stop = () => fail(new DOMException("Aborted", "AbortError"));
        if (signal?.aborted) return stop();
        signal?.addEventListener("abort", stop);
        setTimeout(() => {
          const bytes = Uint8Array.from(
            readFileSync(new URL(`.${path}`, PUBLIC)),
          );
          let given = false;
          done({
            ok: true,
            status: 200,
            arrayBuffer: async () => bytes.buffer,
            body: {
              getReader: () => ({
                read: async () => {
                  if (given) return { done: true };
                  given = true;
                  return { done: false, value: bytes };
                },
              }),
            },
          });
        }, settings.delay(path));
      }),
  })) {
    vi.stubGlobal(name, value);
  }

  const gl = fakeGl();
  return Object.assign(settings, {
    canvas: Object.assign(target(), {
      style: {},
      clientWidth: 1440,
      clientHeight: 900,
      width: 0,
      height: 0,
      getContext: () => gl,
    }) as unknown as HTMLCanvasElement,
  });
}
