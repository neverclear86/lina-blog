import { describe, expect, it } from "vitest";
import { matchesSearch, searchText } from "./post-search";

const text = searchText("MODパック攻略\nネザーへ行く\nMinecraft");

describe("matchesSearch", () => {
  it.each([
    ["", true],
    ["  ", true],
    ["mod", true],
    ["ＭＯＤ", true],
    ["ねざー", true],
    ["ﾈｻﾞｰ", true],
    ["minecraft　攻略", true],
    ["minecraft factorio", false],
    ["村", false],
  ])("「%s」で探すと %s", (query, found) => {
    expect(matchesSearch(text, query)).toBe(found);
  });
});
