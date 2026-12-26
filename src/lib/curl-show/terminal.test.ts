import { describe, expect, it } from "vitest";
import { blankGrid, putCell, putText, ROWS } from "./cells";
import { encodeFrame, encodeLines } from "./terminal";

const START = "\x1b[?2026h\x1b[?25l\x1b[?7l\x1b[20A";
const END = "\x1b[?7h\x1b[?25h\x1b[?2026l\r\n";

describe("encodeFrame", () => {
  it("変わったマスだけを送り、カーソルを絵の下の行へ戻す", () => {
    const next = blankGrid();
    putText(next, 2, 4, "ab", [1, 2, 3]);
    expect(encodeFrame(blankGrid(), next)).toBe(
      `${START}\x1b[2B\x1b[5G\x1b[38;2;1;2;3mab\x1b[0m\x1b[17B${END}`,
    );
  });

  it("絵が同じなら、絵の部分には何も送らない", () => {
    expect(encodeFrame(blankGrid(), blankGrid())).toBe(
      `${START}\x1b[19B${END}`,
    );
  });

  it("全角の文字は、右半分だけが変わったときも文字ごと送る", () => {
    const previous = blankGrid();
    putText(previous, 0, 0, "創", null);
    const next = blankGrid();
    putText(next, 0, 0, "創", null);
    previous[0][1] = { ch: "x", width: 1, fg: null, bg: null };
    expect(encodeFrame(previous, next)).toContain("\x1b[1G創\x1b[0m");
  });

  it("絵の前後に送るものを、決まった位置に入れる", () => {
    const text = encodeFrame(blankGrid(), blankGrid(), {
      before: "<before>",
      after: "<after>",
    });
    expect(text.startsWith("\x1b[?2026h<before>")).toBe(true);
    expect(text.endsWith(`\x1b7<after>\x1b8${END}`)).toBe(true);
  });
});

describe("encodeLines", () => {
  it("行末の何も無いマスを出さず、文字のある行は色を戻して終える", () => {
    const grid = blankGrid();
    putText(grid, 0, 1, "創", [1, 2, 3]);
    // A space with a background can be seen, so the line goes on to it
    putCell(grid, 1, 2, { ch: " ", width: 1, fg: null, bg: [4, 5, 6] });
    expect(encodeLines(grid)).toBe(
      ` \x1b[38;2;1;2;3m創\x1b[0m\n  \x1b[48;2;4;5;6m \x1b[0m\n${"\n".repeat(ROWS - 2)}`,
    );
  });
});
