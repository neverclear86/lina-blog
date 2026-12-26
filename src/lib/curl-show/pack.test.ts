import { describe, expect, it } from "vitest";
import { packShow, unpackShow } from "./pack";

const SENDS = [
  { text: "\n\n\x1b[1mミア\x1b[0m", ticks: 2 },
  { text: "", ticks: 7 },
  { text: "12:3,4:5\n▟█", ticks: 1 },
];

/** Returns the file with `text` as its content. */
const fileOf = (text: string) => new TextEncoder().encode(text).buffer;

describe("packShow と unpackShow", () => {
  it("送信ごとの中身と長さが、詰めて戻しても変わらない", () => {
    const sends = unpackShow(packShow(SENDS).buffer).map((send) => ({
      text: new TextDecoder().decode(send.bytes),
      ticks: send.ticks,
    }));
    expect(sends).toEqual(SENDS);
  });

  it("先頭の行に、文字数ではなくバイト数を書く", () => {
    const file = new TextDecoder().decode(
      packShow([{ text: "ミア", ticks: 3 }]),
    );
    expect(file).toBe("6:3\nミア");
  });

  it.each([
    ["空のファイル", ""],
    ["一覧の無いファイル", "<!doctype html>\n<p>404</p>"],
    ["改行の無いファイル", "6:3"],
  ])("%s は例外にする", (_name, text) => {
    expect(() => unpackShow(fileOf(text))).toThrow("no list of its sends");
  });

  it.each([
    ["途中で切れたファイル", "6:3\nabc"],
    ["余りのあるファイル", "2:3\nabc"],
  ])("%s は例外にする", (_name, text) => {
    expect(() => unpackShow(fileOf(text))).toThrow("bytes, its list says");
  });
});
