import { describe, expect, it } from "vitest";
import { markFiles } from "./face-icon";

describe("markFiles", () => {
  it("45px 以上は通常版を返す", () => {
    expect(markFiles(45)).toEqual({ light: "icon-dark", dark: "icon-ivory" });
    expect(markFiles(96)).toEqual({ light: "icon-dark", dark: "icon-ivory" });
  });

  it("27px から 44px は小サイズ版を返す", () => {
    const small = { light: "icon-small-dark", dark: "icon-small-ivory" };
    expect(markFiles(27)).toEqual(small);
    expect(markFiles(28)).toEqual(small);
    expect(markFiles(44)).toEqual(small);
  });

  it("inverse は default と明暗を入れ替える", () => {
    expect(markFiles(80, "inverse")).toEqual({
      light: "icon-ivory",
      dark: "icon-dark",
    });
    expect(markFiles(28, "inverse")).toEqual({
      light: "icon-small-ivory",
      dark: "icon-small-dark",
    });
  });

  it("27px 未満と数でない大きさは RangeError を投げる", () => {
    expect(() => markFiles(26)).toThrow(RangeError);
    expect(() => markFiles(0)).toThrow(RangeError);
    expect(() => markFiles(Number.NaN)).toThrow(RangeError);
  });
});
