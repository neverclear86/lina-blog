import { describe, expect, it } from "vitest";
import { browserClock, makeSlug } from "./clock";

describe("makeSlug", () => {
  const zeros = (count: number) => new Uint8Array(count);

  it("日本の日付と、6 文字の英数字にする", () => {
    expect(makeSlug(Date.parse("2026-12-25T14:59:59Z"), zeros)).toBe(
      "20261225-aaaaaa",
    );
    expect(makeSlug(Date.parse("2026-12-25T15:00:00Z"), zeros)).toBe(
      "20261226-aaaaaa",
    );
  });

  it("偏る値を捨てて、引き直す", () => {
    const rolls = [
      [255, 0, 35, 252, 36, 251],
      [1, 2, 3, 4, 5, 6],
    ];
    const random = () => new Uint8Array(rolls.shift() ?? []);
    expect(makeSlug(0, random)).toBe("19700101-a9a9bc");
  });

  it("ブラウザの時計は、記事の置き場所に使える名前を作る", () => {
    const clock = browserClock();
    expect(clock.newSlug()).toMatch(/^\d{8}-[a-z0-9]{6}$/);
    expect(clock.newId()).not.toBe(clock.newId());
  });
});
