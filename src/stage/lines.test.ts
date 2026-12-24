import { describe, expect, it } from "vitest";
import { en } from "./lines-en";
import { ja } from "./lines-ja";
import type { Line, Script } from "./lines-types";

/** Returns every line of a script with the place it is in, such as `guide.hero.0.back`. */
function linesOf(script: Script): [string, Line][] {
  const found: [string, Line][] = [];
  const walk = (value: unknown, place: string) => {
    if (typeof value !== "object" || value === null) return;
    if ("face" in value && "text" in value) found.push([place, value as Line]);
    for (const [key, child] of Object.entries(value)) {
      walk(child, place === "" ? key : `${place}.${key}`);
    }
  };
  walk(script, "");
  return found;
}

describe("舞台の台詞", () => {
  it("日本語と英語で、同じ所に同じ数の台詞があり、表情も、返しの有無も同じである", () => {
    const shape = (script: Script) =>
      linesOf(script).map(([place, line]) => [
        place,
        line.face,
        line.reFace,
        line.re !== undefined,
        line.not,
        line.from,
        line.pc,
      ]);
    expect(shape(en)).toEqual(shape(ja));
    const leads = (script: Script) =>
      script.asks.map(({ go, advise }) => [go, advise]);
    expect(leads(en)).toEqual(leads(ja));
  });

  it("英語の台詞に、日本語の文字が残っていない", () => {
    const texts = linesOf(en).flatMap(([, { text, short = "", re = "" }]) => [
      text,
      short,
      re,
    ]);
    expect(
      texts.filter((text) => /[\u3040-\u30ff\u4e00-\u9fff]/.test(text)),
    ).toEqual([]);
  });

  it.each([
    ["ja", ja],
    ["en", en],
  ])("%s の台詞は、窓に収まる 3 行までで、空の行が無い", (_, script) => {
    for (const [place, { text, short }] of linesOf(script)) {
      for (const version of [text, short ?? text]) {
        const lines = version.split("\n");
        expect(lines.length, place).toBeLessThanOrEqual(3);
        expect(
          lines.every((line) => line.trim() !== ""),
          place,
        ).toBe(true);
      }
    }
  });
});
