import { describe, expect, it } from "vitest";
import { type Counts, NO_COUNTS, runWorld } from "./fake-world";

/**
 * More stories: `SYNC_SEED=1000 SYNC_RUNS=5000 bunx vitest run workers/write/src/sync/random.test.ts`.
 * The seeds count up from `SYNC_SEED`, so a story that failed is told again with its own seed and
 * `SYNC_RUNS=1`.
 */
const SEED = Number(process.env.SYNC_SEED ?? 1);
const RUNS = Number(process.env.SYNC_RUNS ?? 60);

describe("無作為の試験", () => {
  it.each([
    ["GitHub と端末の保存をまねる", RUNS, {}],
    [
      "github.ts と store.ts を通す",
      Math.ceil(RUNS / 4),
      { realStore: true, realGitHub: true },
    ],
  ])(
    "文章を失わず、押していないのに公開しない: %s",
    async (_, runs, options) => {
      const total: Counts = { ...NO_COUNTS };
      for (let seed = SEED; seed < SEED + runs; seed++) {
        const { problems, log, counts } = await runWorld(seed, options);
        if (problems.length > 0) {
          expect.fail([`Seed ${seed}:`, ...log].join("\n"));
        }
        for (const name of Object.keys(total) as (keyof Counts)[]) {
          total[name] += counts[name];
        }
      }
      if (runs < 60) return;
      // The stories must have what the rules are for.
      const { copies, held, updated, moved, checking, takeovers, kills } =
        total;
      const { renamed, followed } = total;
      expect(
        [copies, held, updated, moved, checking, takeovers, kills].indexOf(0),
      ).toBe(-1);
      expect(renamed).toBeGreaterThan(runs / 30);
      expect(followed).toBeGreaterThan(runs / 30);
    },
    10_000 + RUNS * 1000,
  );
});
