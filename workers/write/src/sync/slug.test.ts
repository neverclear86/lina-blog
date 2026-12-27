import { describe, expect, it } from "vitest";
import { findSlug, isSameArticle, slugDay, slugOnDay } from "./slug";

const DRAFT = "---\ntitle: 題\n---\n";
const MADE = "20261220-k36gu0";

describe("slugOnDay", () => {
  it("日付の部分だけを、日本の日に替える", () => {
    const day = slugDay(Date.parse("2026-12-26T15:00:00Z"));
    expect(slugOnDay(MADE, DRAFT, day)).toBe("20261227-k36gu0");
    expect(slugOnDay(MADE, DRAFT, "20261220")).toBe(MADE);
  });

  it("決まっていない日付を、言葉でも表せる", () => {
    expect(slugOnDay(MADE, DRAFT, "公開した日")).toBe("公開した日-k36gu0");
  });

  it.each([
    "my-first-article",
    "20261220-hello",
    "20261220-hello-world",
    "20261399-k36gu0",
    "20261220-K36GU0",
  ])("手で付けた %s は変えない", (slug) => {
    expect(slugOnDay(slug, DRAFT, "20261227")).toBe(slug);
  });

  it.each([
    ["日付がある", "---\ntitle: 題\ndate: 2026-12-21\n---\n"],
    ["取り下げの印だけが残る", "---\ntitle: 題\npublished: false\n---\n"],
    ["先頭の設定を読めない", "---\ntitle: [題\n---\n"],
  ])("%s記事の slug は変えない", (_, text) => {
    expect(slugOnDay(MADE, text, "20261227")).toBe(MADE);
  });

  it("値の無い日付は、無いのと同じに扱う", () => {
    const text = "---\ntitle: 題\ndate:\npublished:\n---\n";
    expect(slugOnDay(MADE, text, "20261227")).toBe("20261227-k36gu0");
  });
});

describe("findSlug", () => {
  it("同じ 6 字の slug を、同じ記事と見る", () => {
    expect(isSameArticle(MADE, "20261227-k36gu0")).toBe(true);
    expect(isSameArticle(MADE, "20261220-k36gu1")).toBe(false);
    expect(isSameArticle("about-k36gu0", "20261227-k36gu0")).toBe(false);
  });

  it("元の slug があればそれを、無ければただ 1 つの同じ記事を選ぶ", () => {
    const [next, other] = ["20261227-k36gu0", "20261228-k36gu0"];
    expect(findSlug(MADE, [next, MADE])).toBe(MADE);
    expect(findSlug(MADE, ["20261227-aaaaaa", next])).toBe(next);
    expect(findSlug(MADE, [next, other])).toBeNull();
    expect(findSlug(MADE, [])).toBeNull();
  });
});
