import { describe, expect, it } from "vitest";
import { blankGrid, COLUMNS, putText, textWidth } from "./cells";

/** Returns the characters of a row, without the blanks at its end. */
function rowText(grid: ReturnType<typeof blankGrid>, row: number): string {
  return grid[row]
    .map((cell) => cell.ch)
    .join("")
    .trimEnd();
}

describe("textWidth", () => {
  it("全角を 2 桁、半角と罫線と星を 1 桁に数える", () => {
    expect(textWidth("創好リナ")).toBe(8);
    expect(textWidth("「」")).toBe(4);
    expect(textWidth("Lina ─★█")).toBe(8);
  });
});

describe("putText", () => {
  it("全角の文字は 2 マスを使い、右のマスは幅 0 になる", () => {
    const grid = blankGrid();
    putText(grid, 0, 3, "創a", null);
    expect(grid[0].slice(3, 6).map((cell) => cell.width)).toEqual([2, 0, 1]);
  });

  it("全角の文字の片側に重ねて書くと、もう片側は空白になる", () => {
    const grid = blankGrid();
    putText(grid, 0, 0, "創好", null);
    putText(grid, 0, 1, "ab", null);
    expect(rowText(grid, 0)).toBe(" ab");
    expect(grid[0].slice(0, 4).map((cell) => cell.width)).toEqual([1, 1, 1, 1]);
  });

  it("右端からはみ出す文字は書かず、全角の半分だけを残すこともしない", () => {
    const grid = blankGrid();
    putText(grid, 0, COLUMNS - 2, "abc", null);
    putText(grid, 1, COLUMNS - 1, "創", null);
    expect(grid[0]).toHaveLength(COLUMNS);
    expect(rowText(grid, 0).endsWith("ab")).toBe(true);
    expect(rowText(grid, 1)).toBe("");
  });
});
