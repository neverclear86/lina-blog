import { describe, expect, it } from "vitest";
import { ANSI_ART_COLUMNS } from "./ansi-art/ansi-art";
import { buildTextCard } from "./text-card";
import { displayWidth, type TextSitePost } from "./text-site";

const site = new URL("https://example.com");
const ART = `${"#".repeat(ANSI_ART_COLUMNS)}\x1b[0m\n`.repeat(24);

const post = (
  slug: string,
  date: string,
  title = `記事 ${slug}`,
  sponsor?: { name: string },
): TextSitePost => ({ data: { title, slug, date: new Date(date), sponsor } });

const posts = [
  post("20260101-aaaaaa", "2026-01-01"),
  post("20260301-cccccc", "2026-03-01"),
  post("20260201-bbbbbb", "2026-02-01"),
];

/** The card without its escape sequences, by line. */
function lines(card: string): string[] {
  const text = card
    .split("\x1b")
    .map((part, index) => (index === 0 ? part : part.replace(/^\[[\d;]*m/, "")))
    .join("");
  return text.slice(0, -1).split("\n");
}

/** What is beside the art, by line. */
const beside = (card: string) =>
  lines(card).map((line) => line.slice(ANSI_ART_COLUMNS + 2));

describe("buildTextCard", () => {
  it.each(["ja", "en"] as const)(
    "%s: 記事が 2 件あると、80 桁 24 行に収まる",
    (locale) => {
      const card = lines(buildTextCard(locale, posts, site, ART));
      expect(card).toHaveLength(24);
      for (const line of card) {
        expect(displayWidth(line), line).toBeLessThanOrEqual(80);
      }
    },
  );

  it("絵の横に、名前、仕事、記事、動画、リンク、メールを並べる", () => {
    expect(beside(buildTextCard("ja", posts, site, ART))).toEqual([
      "創好リナ（Tsukusu Lina）",
      "バーチャルイキリプログラマ",
      "",
      "Works  フリーランスエンジニア(主にWeb系)",
      "Likes  自動化 / 美しいコード / LT /",
      "       様子のおかしい技術 / Minecraft / VR",
      "言語   TypeScript / Gleam / Emela",
      "",
      "書いてみた",
      "03.01  記事 20260301-cccccc",
      "       example.com/blog/20260301-cccccc/",
      "02.01  記事 20260201-bbbbbb",
      "       example.com/blog/20260201-bbbbbb/",
      "",
      "動画/配信",
      "youtube.com/@LinaTsukusu",
      "",
      "リンク",
      "x.com/TsukusuLina",
      "github.com/neverclear86",
      "zenn.dev/linatsukusu",
      "",
      "お仕事の依頼",
      "contact@ikili.pro",
    ]);
  });

  it("絵の行はそのまま左に置き、文のほうが長ければ空白で埋める", () => {
    const card = lines(buildTextCard("ja", posts, site, "#".repeat(34)));
    expect(card).toHaveLength(24);
    expect(card[0]).toBe(`${"#".repeat(34)}  創好リナ（Tsukusu Lina）`);
    expect(card[1]).toBe(`${" ".repeat(36)}バーチャルイキリプログラマ`);
  });

  it.each([
    ["ja", "まだ記事はありません。"],
    ["en", "No posts yet."],
  ] as const)("%s: 記事が無ければ、%s と書く", (locale, message) => {
    expect(beside(buildTextCard(locale, [], site, ART))).toContain(message);
  });

  it("日付は日本時間で書き、スポンサー付きの記事に【PR】を付ける", () => {
    const sponsored = post("a", "2026-01-01T20:00:00Z", "紹介", { name: "A" });
    expect(beside(buildTextCard("ja", [sponsored], site, ART))).toContain(
      "01.02  【PR】紹介",
    );
  });

  it("長い題は ... で切り、長い住所は切らない", () => {
    const slug = "long-slug".repeat(5);
    const card = beside(
      buildTextCard(
        "ja",
        [post(slug, "2026-01-01", "長".repeat(50))],
        site,
        ART,
      ),
    );
    const title = card.find((line) => line.startsWith("01.01  ")) ?? "";
    expect(title).toMatch(/長\.\.\.$/);
    expect(displayWidth(title)).toBeLessThanOrEqual(44);
    expect(card).toContain(`       example.com/blog/${slug}/`);
  });

  it("色を付けた文は、行の中で色を戻す", () => {
    for (const line of buildTextCard("ja", posts, site, ART).split("\n")) {
      const codes = line.split("\x1b[").slice(1);
      expect((codes.at(-1) ?? "0m").startsWith("0m"), line).toBe(true);
    }
  });

  it("site が無いと例外を投げる", () => {
    expect(() => buildTextCard("ja", [], undefined, ART)).toThrow(
      "astro.config.mjs",
    );
  });
});
