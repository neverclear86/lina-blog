import { beforeAll, describe, expect, it } from "vitest";
import { LOCALES, type Locale } from "../../i18n/locales";
import { CONTACT_EMAIL, PROFILE_LINKS } from "../profile-links";
import { loadShowArt, type ShowArt } from "./art";
import { cardRows, miaLines } from "./card";
import { COLUMNS, charWidth, type Grid, ROWS, textWidth } from "./cells";
import { countFlashes } from "./flashes";
import { TICK_MS } from "./pack";
import { renderCard, renderShow, type Show } from "./show";
import { SHOW_STRINGS } from "./strings";
import { TIER_ODDS, TIERS, type Tier } from "./tiers";

const SHOWS = LOCALES.flatMap((locale) =>
  TIERS.map((tier): [Locale, Tier] => [locale, tier]),
);

const shows = new Map<string, Show>();
let art: ShowArt;

function showOf(locale: Locale, tier: Tier): Show {
  const show = shows.get(`${locale}-${tier}`);
  if (show === undefined) throw new Error("the show has not been drawn");
  return show;
}

beforeAll(async () => {
  art = await loadShowArt();
  for (const [locale, tier] of SHOWS) {
    shows.set(`${locale}-${tier}`, renderShow(tier, locale, art));
  }
}, 60_000);

/** Splits a text into escape sequences and single characters. */
function tokens(text: string): string[] {
  const [start, ...parts] = text.split("\x1b");
  return [
    ...start,
    ...parts.flatMap((part) => {
      const sequence = part.match(/^(?:\[[?\d;]*[@-~]|[78])/)?.[0] ?? "";
      return [`\x1b${sequence}`, ...part.slice(sequence.length)];
    }),
  ];
}

/** Removes the sequences that set colors, and no others. */
function withoutColors(text: string): string {
  return tokens(text)
    .filter((token) => !/^.\[[\d;]*m$/su.test(token))
    .join("");
}

/** Returns whether a mode of the terminal is on after a text, or `undefined` if it is not set. */
function lastMode(text: string, mode: number): boolean | undefined {
  const last = tokens(text).findLast((token) =>
    [`\x1b[?${mode}h`, `\x1b[?${mode}l`].includes(token),
  );
  return last?.endsWith("h");
}

/** Returns the rightmost column that a text writes a character to. */
function rightmostColumn(text: string): number {
  let column = 0;
  let rightmost = 0;
  for (const token of tokens(text)) {
    if (token === "\r" || token === "\n") {
      column = 0;
    } else if (/^.\[\d+G$/su.test(token)) {
      column = Number(token.slice(2, -1)) - 1;
    } else if (!token.startsWith("\x1b")) {
      column += charWidth(token);
      rightmost = Math.max(rightmost, column);
    }
  }
  return rightmost;
}

function gridLines(grid: Grid): string[] {
  return grid.map((row) => row.map((cell) => cell.ch).join(""));
}

/** Returns the text of each row of the card. */
function rowsOfCard(locale: Locale): string[] {
  return cardRows(locale).map((row) => row.map(([text]) => text).join(""));
}

describe.each(SHOWS)("renderShow (%s, %s)", (locale, tier) => {
  // The free plan of Workers allows 10 ms of CPU time, and each send takes some (see play.ts)
  it("送信は 50 回以下で、合計は 5 秒前後", () => {
    const { sends } = showOf(locale, tier);
    const ticks = sends.reduce((sum, send) => sum + send.ticks, 0);
    expect(sends.length).toBeLessThanOrEqual(50);
    expect((ticks * TICK_MS) / 1000).toBeGreaterThan(4.5);
    expect((ticks * TICK_MS) / 1000).toBeLessThan(5.5);
  });

  it("どの送信の後で止めても、行の折り返しとカーソルの表示が戻っている", () => {
    for (const { text } of showOf(locale, tier).sends) {
      expect(lastMode(text, 7)).toBe(true);
      expect(lastMode(text, 25)).toBe(true);
      // Synchronized output is over, or the terminal would hold the picture back
      expect(lastMode(text, 2026)).toBe(false);
      expect(text.endsWith("\r\n")).toBe(true);
    }
  });

  it("端末全体の反転は 2 回で、最後の送信の後では解けている", () => {
    const { sends, frames } = showOf(locale, tier);
    let reversed = false;
    const states = sends.map(({ text }) => {
      reversed = lastMode(text, 5) ?? reversed;
      return reversed;
    });
    expect(frames.map((frame) => frame.reversed)).toEqual(states);
    expect(states.filter((on, i) => on && !states[i - 1])).toHaveLength(2);
    expect(states.at(-1)).toBe(false);
  });

  it("点滅は、どの 1 秒でも 3 回以下", () => {
    const { luminance, red } = countFlashes(showOf(locale, tier).frames);
    expect(luminance).toBeLessThanOrEqual(3);
    expect(red).toBeLessThanOrEqual(3);
  });

  it("80 桁より右には文字を書かない", () => {
    for (const { text } of showOf(locale, tier).sends) {
      expect(rightmostColumn(text)).toBeLessThanOrEqual(COLUMNS);
    }
  });

  it("最後の絵に、カード、ミアのセリフ、結果とその確率がすべて出る", () => {
    const { frames } = showOf(locale, tier);
    const lines = gridLines(frames[frames.length - 1].grid);
    rowsOfCard(locale).forEach((row, i) => {
      expect(lines[i + 1]).toContain(row);
    });
    const { mia, again } = SHOW_STRINGS[locale];
    const text = lines.join("\n");
    const [first, second] = miaLines(locale, tier);
    expect(text).toContain(`${mia.quotes[0]}${first}`);
    expect(text).toContain(`${second}${mia.quotes[1]}`);
    expect(text).toContain(`${again} curl ikili.pro`);
    expect(lines[1]).toMatch(new RegExp(` ${tier.toUpperCase()} $`));
    expect(lines[ROWS - 1]).toMatch(
      new RegExp(`${tier.toUpperCase()} .+ ${TIER_ODDS[tier]}% $`),
    );
  });
});

describe.each(LOCALES)("renderCard (%s)", (locale) => {
  let card = "";
  let lines: string[] = [];

  beforeAll(() => {
    card = renderCard(locale, art);
    lines = withoutColors(card).split("\n");
  });

  it("80 桁以下の 20 行で、改行で終わる", () => {
    expect(lines).toHaveLength(ROWS + 1);
    expect(lines.at(-1)).toBe("");
    for (const line of lines) {
      expect(textWidth(line)).toBeLessThanOrEqual(COLUMNS);
    }
  });

  it("色のほかのエスケープと制御文字を含まない", () => {
    expect(lines.join("")).not.toMatch(/\p{Cc}/u);
  });

  it("どの行も、色を戻して終わる", () => {
    for (const line of card.split("\n").slice(0, -1)) {
      expect(line === "" || line.endsWith("\x1b[0m")).toBe(true);
    }
  });

  it("カードの文言、連絡先、ミアのセリフ、全文の見方が、その言語で出る", () => {
    const text = lines.join("\n");
    for (const row of rowsOfCard(locale)) expect(text).toContain(row);
    expect(text).toContain(CONTACT_EMAIL);
    const { name, mia, fullText } = SHOW_STRINGS[locale];
    expect(text).toContain(name);
    expect(text).toContain(mia.name);
    for (const line of miaLines(locale)) expect(text).toContain(line);
    expect(text).toContain(`${fullText} curl ikili.pro/text/${locale}.txt`);
  });

  it("載せるプロフィールのアドレスは、サイトのリンクと同じ", () => {
    const text = lines.join("\n");
    for (const id of ["youtube", "twitter", "github"]) {
      const link = PROFILE_LINKS.find((profile) => profile.id === id);
      expect(link).toBeDefined();
      expect(text).toContain(link?.label[locale]);
      expect(text).toContain(link?.url.split("/").pop());
    }
  });
});
