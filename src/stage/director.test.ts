import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "../test/fake-browser";
import type { ShotId } from "./shots";

let browser: ReturnType<typeof fakeBrowser>;

beforeEach(() => {
  browser = fakeBrowser();
});
afterEach(() => {
  expect(browser.frozen).toBe(false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

/** Lets the time of the page pass. */
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Starts the stage at the section `at` and waits until it is at rest. */
async function stageAt(at: ShotId) {
  const { Director } = await import("./director");
  const director = new Director(browser.canvas);
  director.target = at;
  void director.late();
  await pass(4000);
  expect([director.phase, director.shot]).toEqual(["idle", at]);
  return director;
}

describe("Director", () => {
  it("隣の区画へ移り、着いたら止まる", async () => {
    const director = await stageAt("hero");
    director.go("about");
    await pass(300);
    expect(director.phase).toBe("play");
    await pass(3000);
    expect([director.phase, director.shot]).toEqual(["idle", "about"]);
  });

  it.each([20, 60, 100])(
    "映像の最初のコマが出る前に次へ送っても（%i ミリ秒）、固まらずに 2 つ先へ着く",
    async (gap) => {
      browser.firstFrame = 10;
      const director = await stageAt("watch");
      director.go("mia");
      await pass(gap);
      director.go("contact");
      await pass(6000);
      expect([director.phase, director.shot]).toEqual(["idle", "contact"]);
    },
  );

  it("映像の途中で、間の区画を通る行き先に変えても、着く", async () => {
    const director = await stageAt("blog");
    director.go("about");
    await pass(4000);
    director.go("blog");
    await pass(400);
    director.go("hero");
    await pass(5000);
    expect([director.phase, director.shot]).toEqual(["idle", "hero"]);
  });

  it("映像を復号できなくなった移動の途中で次へ送っても、固まらずに着く", async () => {
    browser.firstFrame = 30;
    const director = await stageAt("hero");
    director.go("about");
    await pass(500);
    const film = director.clipOf("hero", "about");
    film.failed = true;
    await pass(100);
    director.go("blog");
    await pass(6000);
    expect([director.phase, director.shot]).toEqual(["idle", "blog"]);
  });

  it.each(["hero", "about", "blog", "watch", "mia", "contact"] as const)(
    "%s の「1周」は、押すと勢いよく 1 周して、正面で止まる",
    async (at) => {
      const director = await stageAt(at);
      void director.whirl(1);
      let yaw = director.view.yaw,
        round = 0,
        most = 0,
        fast = 0;
      for (let time = 0; time < 5000; time += 50) {
        await pass(50);
        const step = director.view.yaw - yaw;
        yaw = director.view.yaw;
        // From 179 to -179 degrees it has gone on by 2 degrees
        round += step - Math.round(step / 360) * 360;
        most = Math.max(most, Math.abs(round));
        if (most < 300) fast = time;
      }
      expect(most).toBeGreaterThan(345);
      // Most of it is over within a second; it slows down only at the end
      expect(fast).toBeLessThan(1000);
      expect([director.phase, director.shot]).toEqual(["idle", at]);
    },
  );

  it("「1周」の途中で次の区画へ送ると、回り終えるのを待たずに移る", async () => {
    const director = await stageAt("mia");
    void director.whirl(1);
    await pass(400);
    expect(director.phase).toBe("turn");
    director.go("contact");
    await pass(5000);
    expect([director.phase, director.shot]).toEqual(["idle", "contact"]);
  });

  it.each([
    [1024, 768, 539],
    [1240, 930, 652],
    [1280, 720, 673],
    [1440, 810, 777],
    [1920, 1080, 1236],
  ])(
    "プロフィールでは、差し出した手が本文に触れず、顔も左へ切れない（%i×%i）",
    async (width, height, text) => {
      const director = await stageAt("about");
      director.column = () => text;
      // The text is measured again when the window changes size
      Object.assign(browser.canvas, {
        clientWidth: width,
        clientHeight: height,
      });
      await pass(100);
      const { SHOTS } = await import("./shots"),
        { s, ox } = director.place("about"),
        [hair, hand] = SHOTS.about.reach ?? [0, 0],
        px = (x: number) => width / 2 + ((x * s + ox) * height) / 2;
      expect(px(hand)).toBeLessThanOrEqual(text - 23);
      expect(px(hair)).toBeGreaterThan(-0.04 * height);
    },
  );

  it("絵が届かず静止画になった区画へ、次の絵が届く前に戻ると、届いてから動く絵に替わる", async () => {
    browser.delay = (path) =>
      path.includes("rigs/mia")
        ? 12000
        : path.includes("rigs/contact")
          ? 6000
          : 30;
    const director = await stageAt("hero");
    const missing: (ShotId | undefined)[] = [];
    director.onmiss = (id) => missing.push(id);
    director.go("mia");
    await pass(10000);
    expect(missing.at(-1)).toBe("mia");
    director.go("contact");
    await pass(3000);
    director.go("mia");
    await pass(30000);
    expect([director.phase, director.shot]).toEqual(["idle", "mia"]);
    expect(missing.at(-1)).toBeUndefined();
  });
});
