import type { Clock } from "./ports";

/** How long the author has to stop typing. */
export const QUIET_MS = 10_000;
/** The least time between the end of one sync and the next that typing starts. */
export const APART_MS = 60_000;
/** When to try again after a failure that may pass by itself. */
export const RETRY_MS = 60_000;

export type Schedule = {
  /** The author has typed. A sync comes when the typing stops, but not too often. */
  typed(): void;
  /**
   * Something happened after which there is no reason to wait: an article was closed, the page was
   * opened, hidden or shown again, or the network came back.
   */
  now(): void;
  /** Stops for good. A sync that is running still ends. */
  stop(): void;
};

/** What the schedule has to know about a sync that ended. */
export type Sent = {
  /** Whether to try again without a sign from the author. */
  again: boolean;
  /** GitHub asks not to be called before this time, in milliseconds of the epoch. */
  notBefore: number | null;
};

/**
 * Decides when to sync. Nothing is sent while the page is closed: a sync in the background would be a
 * second sender, and only Android has one.
 *
 * @param options.send Runs a sync. It does not throw, and is not called again before it has ended.
 * @param options.planned Told when the next try after a failure is, or `null` when there is none.
 */
export function createSchedule(options: {
  clock: Pick<Clock, "now" | "after">;
  send: () => Promise<Sent>;
  planned?: (at: number | null) => void;
}): Schedule {
  const { clock, send, planned } = options;
  let cancel: (() => void) | null = null;
  /** When the timer goes off. */
  let due = Number.POSITIVE_INFINITY;
  let ended = Number.NEGATIVE_INFINITY;
  let notBefore = Number.NEGATIVE_INFINITY;
  let running = false;
  let stopped = false;
  /** What happened while a sync was running. It may have come too late for that sync. */
  let missed: "typed" | "now" | null = null;

  function plan(time: number): void {
    if (stopped) return;
    cancel?.();
    due = Math.max(time, notBefore);
    const at = due;
    cancel = clock.after(Math.max(0, at - clock.now()), () => {
      cancel = null;
      due = Number.POSITIVE_INFINITY;
      void run();
    });
  }

  async function run(): Promise<void> {
    running = true;
    const sent = await send();
    running = false;
    ended = clock.now();
    notBefore = sent.notBefore ?? Number.NEGATIVE_INFINITY;
    const happened = missed;
    missed = null;
    if (sent.notBefore !== null) plan(sent.notBefore);
    else if (happened === "now") plan(ended);
    else if (happened === "typed") typed();
    else if (sent.again) plan(ended + RETRY_MS);
    if (stopped) return;
    planned?.(sent.again || sent.notBefore !== null ? due : null);
  }

  function typed(): void {
    if (running) {
      missed ??= "typed";
      return;
    }
    plan(Math.max(clock.now() + QUIET_MS, ended + APART_MS));
  }

  return {
    typed,
    now() {
      if (running) missed = "now";
      else plan(clock.now());
    },
    stop() {
      stopped = true;
      cancel?.();
    },
  };
}
