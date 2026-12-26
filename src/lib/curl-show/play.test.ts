import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubWorkersGlobals } from "../../test/workers-globals";
import { TICK_MS } from "./pack";
import { playShow } from "./play";

const SENDS = [
  { bytes: new Uint8Array([1]), ticks: 2 },
  { bytes: new Uint8Array([2]), ticks: 6 },
  { bytes: new Uint8Array([3]), ticks: 1 },
];

describe("playShow", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubWorkersGlobals();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("1 つ目はすぐ、2 つ目からは前の送信の長さだけ待って渡し、最後の後に閉じる", async () => {
    const start = Date.now();
    const reader = playShow(SENDS).getReader();
    const got: [number, number][] = [];
    const done = (async () => {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        got.push([value[0], Date.now() - start]);
      }
    })();
    await vi.runAllTimersAsync();
    await done;
    expect(got.map(([id]) => id)).toEqual([1, 2, 3]);
    for (const [i, ticks] of [0, 2, 8].entries()) {
      expect(Math.abs(got[i][1] - ticks * TICK_MS)).toBeLessThanOrEqual(2);
    }
  });

  it("読まれるまでは、タイマーを作らない", async () => {
    playShow(SENDS);
    await vi.advanceTimersByTimeAsync(1000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("途中で読むのをやめたら、残りを送らない", async () => {
    const reader = playShow(SENDS).getReader();
    await reader.read();
    const pending = reader.read();
    await reader.cancel();
    await vi.runAllTimersAsync();
    expect((await pending).done).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
