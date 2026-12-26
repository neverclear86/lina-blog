import { describe, expect, it } from "vitest";
import { cardPath, drawTier, showPath, TIER_ODDS, TIERS } from "./tiers";

describe("drawTier", () => {
  it("確率の合計は 100% である", () => {
    const total = TIERS.reduce((sum, tier) => sum + TIER_ODDS[tier], 0);
    expect(total).toBe(100);
  });

  it("0 以上 1 未満を等間隔に引くと、TIER_ODDS のとおりの割合で出る", () => {
    const count = { r: 0, sr: 0, ssr: 0 };
    for (let i = 0; i < 1000; i++) count[drawTier((i + 0.5) / 1000)] += 1;
    expect(count).toEqual({ r: 800, sr: 170, ssr: 30 });
  });

  it.each([
    [0, "ssr"],
    [0.0299, "ssr"],
    [0.0301, "sr"],
    [0.1999, "sr"],
    [0.2001, "r"],
    [0.9999, "r"],
  ])("%d なら %s を返す", (roll, tier) => {
    expect(drawTier(roll)).toBe(tier);
  });
});

describe("ファイルの場所", () => {
  it("言語と結果ごとの演出と、言語ごとのカードの場所を返す", () => {
    expect(showPath("ja", "ssr")).toBe("/ansi/show/ja-ssr.bin");
    expect(cardPath("en")).toBe("/ansi/card/en.txt");
  });
});
