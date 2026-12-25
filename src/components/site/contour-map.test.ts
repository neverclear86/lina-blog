import { describe, expect, it } from "vitest";
import {
  blurField,
  HILLS_TOP,
  hillsAt,
  type TakeLine,
  traceContours,
} from "./contour-map";

/** A field whose heights `heightAt` gives. */
function fieldOf(
  width: number,
  height: number,
  heightAt: (x: number, y: number) => number,
): Float32Array {
  return Float32Array.from({ length: width * height }, (_, i) =>
    heightAt(i % width, Math.floor(i / width)),
  );
}

/** The pieces that `traceContours` gives. */
function pieces(
  field: Float32Array,
  width: number,
  height: number,
  offset = 0,
): Parameters<TakeLine>[] {
  const found: Parameters<TakeLine>[] = [];
  traceContours(field, width, height, offset, (...piece) => found.push(piece));
  return found;
}

describe("traceContours", () => {
  it("平らな所には線を引かない", () => {
    expect(pieces(new Float32Array(9).fill(1.5), 3, 3)).toEqual([]);
  });

  it("坂では、高さが整数になる所に、まっすぐな線を引く", () => {
    const slope = fieldOf(3, 2, (x) => x * 2 + 0.5);
    expect(pieces(slope, 3, 2)).toEqual([
      [1, 0.25, 0, 0.25, 1],
      [2, 0.75, 0, 0.75, 1],
      [3, 1.25, 0, 1.25, 1],
      [4, 1.75, 0, 1.75, 1],
    ]);
  });

  it("offset の分だけ、線を高い所へずらす", () => {
    const slope = fieldOf(2, 2, (x) => x * 2 + 1);
    expect(pieces(slope, 2, 2, 0.5)).toEqual([
      [1, 0.25, 0, 0.25, 1],
      [2, 0.75, 0, 0.75, 1],
    ]);
  });

  it("山のまわりの線は、どの高さでも閉じる", () => {
    const hill = fieldOf(21, 21, (x, y) => 5.3 - Math.hypot(x - 10, y - 10));
    const ends = new Map<string, number>();
    for (const [level, x1, y1, x2, y2] of pieces(hill, 21, 21)) {
      if (level < 0) continue;
      for (const [x, y] of [
        [x1, y1],
        [x2, y2],
      ]) {
        const end = `${level} ${x.toFixed(3)} ${y.toFixed(3)}`;
        ends.set(end, (ends.get(end) ?? 0) + 1);
      }
    }
    expect(new Set([...ends.keys()].map((end) => end[0])).size).toBe(6);
    expect(new Set(ends.values())).toEqual(new Set([2]));
  });
});

describe("blurField", () => {
  it("点を、合計を変えずに、まわりへ広げる", () => {
    const field = fieldOf(11, 11, (x, y) => (x === 5 && y === 5 ? 1 : 0));
    blurField(field, 11, 11, 1);
    expect(field.reduce((sum, value) => sum + value)).toBeCloseTo(1, 5);
    expect(field[5 * 11 + 5]).toBeCloseTo(1 / 9, 5);
    expect(field[5 * 11 + 3]).toBeCloseTo(1 / 27, 5);
    expect(field[5 * 11 + 2]).toBe(0);
  });
});

describe("hillsAt", () => {
  it("高さは HILLS_TOP を超えない", () => {
    for (let i = 0; i < 2000; i++) {
      const height = hillsAt((i % 40) / 4, i / 100, i);
      expect(Math.abs(height)).toBeLessThanOrEqual(HILLS_TOP);
    }
  });
});
