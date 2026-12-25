import { describe, expect, it } from "vitest";
import { translate } from "../i18n/ui";
import { openGraphTags, pageDescription, twitterTags } from "./page-meta";

describe("pageDescription", () => {
  it("説明文を渡すとそのまま返す", () => {
    expect(pageDescription("ja", "ページの説明")).toBe("ページの説明");
  });

  it("説明文を省略すると、その言語のサイトの説明文を返す", () => {
    expect(pageDescription("ja", undefined)).toBe(
      translate("ja", "site.description"),
    );
    expect(pageDescription("en", undefined)).toBe(
      translate("en", "site.description"),
    );
  });
});

describe("openGraphTags", () => {
  it("日本語のページは og の 9 つをこの順に返し、og:locale は ja_JP になる", () => {
    expect(
      openGraphTags({
        lang: "ja",
        title: "ikili.pro",
        description: "ページの説明",
        url: "https://example.com/blog/hello/",
        image: "https://example.com/stage/ogp-ja.jpg",
      }),
    ).toEqual([
      { property: "og:title", content: "ikili.pro" },
      { property: "og:description", content: "ページの説明" },
      {
        property: "og:url",
        content: "https://example.com/blog/hello/",
      },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "ikili.pro" },
      { property: "og:locale", content: "ja_JP" },
      { property: "og:image", content: "https://example.com/stage/ogp-ja.jpg" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
    ]);
  });

  it("英語のページの og:locale は en_US になる", () => {
    expect(
      openGraphTags({
        lang: "en",
        title: "ikili.pro",
        description: "Description",
        url: "https://example.com/en/",
        image: "https://example.com/stage/ogp-en.jpg",
      }),
    ).toContainEqual({ property: "og:locale", content: "en_US" });
  });
});

describe("twitterTags", () => {
  it("twitter:card を summary_large_image にして twitter:image を続ける", () => {
    expect(twitterTags("https://example.com/stage/ogp-ja.jpg")).toEqual([
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "twitter:image",
        content: "https://example.com/stage/ogp-ja.jpg",
      },
    ]);
  });
});
