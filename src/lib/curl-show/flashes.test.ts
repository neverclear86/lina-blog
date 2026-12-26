import { describe, expect, it } from "vitest";
import { type Cell, COLUMNS, ROWS } from "./cells";
import { countFlashes, type FlashFrame } from "./flashes";

/** Two seconds of pictures in which `gray` gives the background of each cell. */
function pictures(gray: (tick: number, cell: number) => number): FlashFrame[] {
  return Array.from({ length: 48 }, (_, tick) => ({
    grid: Array.from({ length: ROWS }, (_, row) =>
      Array.from({ length: COLUMNS }, (_, column): Cell => {
        const value = gray(tick, row * COLUMNS + column);
        return { ch: " ", width: 1, fg: null, bg: [value, value, value] };
      }),
    ),
    reversed: false,
    ticks: 1,
  }));
}

describe("countFlashes", () => {
  it("全体が 1 秒に 5 回近く明滅する絵を、5 回と数える", () => {
    const blink = pictures((tick) => (tick % 5 < 2 ? 255 : 0));
    expect(countFlashes(blink)).toEqual({ luminance: 5, red: 0 });
  });

  it("ゆっくり明滅する絵は 3 回以下に数える", () => {
    const slow = pictures((tick) => (tick % 10 < 5 ? 255 : 0));
    const { luminance } = countFlashes(slow);
    expect(luminance).toBeGreaterThan(0);
    expect(luminance).toBeLessThanOrEqual(3);
  });

  it("小さい点がばらばらに光る絵は 0 回と数える", () => {
    const dots = pictures((tick, cell) =>
      (cell * 7919 + tick * 104729) % 40 === 0 ? 255 : 0,
    );
    expect(countFlashes(dots)).toEqual({ luminance: 0, red: 0 });
  });

  it("一度だけ明るくなる絵は 0 回と数える", () => {
    const ramp = pictures((tick) => tick * 5);
    expect(countFlashes(ramp)).toEqual({ luminance: 0, red: 0 });
  });

  it("端末全体の反転も明滅に数える", () => {
    const [picture] = pictures(() => 0);
    const grid = picture.grid.map((row) =>
      row.map((cell): Cell => ({ ...cell, bg: null })),
    );
    const frames = Array.from({ length: 12 }, (_, i) => ({
      grid,
      reversed: i % 2 === 1,
      ticks: 2,
    }));
    expect(countFlashes(frames).luminance).toBeGreaterThan(3);
  });
});
