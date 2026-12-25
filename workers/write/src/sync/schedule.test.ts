import { describe, expect, it, vi } from "vitest";
import { FakeClock } from "./fake-page";
import { createSchedule, type Sent } from "./schedule";

const DONE: Sent = { again: false, notBefore: null };
const FAILED: Sent = { again: true, notBefore: null };

/** Makes a schedule whose syncs take `takes` milliseconds, and notes when each started. */
function start(takes = 0) {
  const clock = new FakeClock();
  const began = clock.now();
  const starts: number[] = [];
  const results: Sent[] = [];
  const planned = vi.fn<(at: number | null) => void>();
  const schedule = createSchedule({
    clock,
    planned: (at) => planned(at && (at - began) / 1000),
    send: () => {
      starts.push((clock.now() - began) / 1000);
      return new Promise((resolve) => {
        clock.after(takes, () => resolve(results.shift() ?? DONE));
      });
    },
  });
  const pass = (seconds: number) => clock.pass(seconds * 1000);
  return { clock, schedule, starts, results, planned, pass, began };
}

describe("createSchedule", () => {
  it("入力が 10 秒止まったら送る", async () => {
    const { schedule, starts, pass } = start();
    for (let n = 0; n < 5; n++) {
      schedule.typed();
      await pass(9);
    }
    expect(starts).toEqual([]);
    await pass(1);
    expect(starts).toEqual([46]);
    await pass(600);
    expect(starts).toEqual([46]);
  });

  it("入力で送るのは、前の送信から 1 分あける", async () => {
    const { schedule, starts, pass } = start();
    schedule.typed();
    await pass(12);
    schedule.typed();
    await pass(57);
    expect(starts).toEqual([10]);
    await pass(1);
    expect(starts).toEqual([10, 70]);
  });

  it("閉じた、隠れた、つながった、戻ったときは、すぐ送る", async () => {
    const { schedule, starts, pass } = start();
    schedule.typed();
    await pass(10);
    schedule.typed();
    schedule.now();
    await pass(0);
    expect(starts).toEqual([10, 10]);
    await pass(600);
    expect(starts).toEqual([10, 10]);
  });

  it("送っている間に起きたことは、終わってから送る", async () => {
    const { schedule, starts, pass } = start(5000);
    schedule.now();
    await pass(1);
    schedule.typed();
    await pass(4);
    expect(starts).toEqual([0]);
    await pass(60);
    expect(starts).toEqual([0, 65]);
    schedule.now();
    schedule.typed();
    await pass(5);
    expect(starts).toEqual([0, 65, 70]);
  });

  it("失敗したら 1 分後にもう一度送り、その時刻を知らせる", async () => {
    const { schedule, starts, results, planned, pass } = start();
    results.push(FAILED, FAILED);
    schedule.now();
    await pass(0);
    expect(planned.mock.lastCall).toEqual([60]);
    await pass(60);
    expect(planned.mock.lastCall).toEqual([120]);
    await pass(60);
    expect(starts).toEqual([0, 60, 120]);
    expect(planned.mock.lastCall).toEqual([null]);
  });

  it("GitHub が待つように言った時刻より前には、何があっても送らない", async () => {
    const { schedule, starts, results, planned, pass, began } = start();
    results.push({ again: true, notBefore: began + 300_000 });
    schedule.now();
    await pass(1);
    schedule.typed();
    schedule.now();
    await pass(298);
    expect(starts).toEqual([0]);
    expect(planned.mock.lastCall).toEqual([300]);
    await pass(1);
    expect(starts).toEqual([0, 300]);
  });

  it("止めたら、時計を残さず、もう送らない", async () => {
    const { clock, schedule, starts, results, pass } = start(1000);
    results.push(FAILED);
    schedule.now();
    await pass(0);
    schedule.stop();
    schedule.typed();
    await pass(1);
    schedule.now();
    expect(clock.waiting).toEqual([]);
    await pass(600);
    expect(starts).toEqual([0]);

    const other = start();
    other.schedule.typed();
    other.schedule.stop();
    expect(other.clock.waiting).toEqual([]);
  });
});
