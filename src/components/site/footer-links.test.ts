import { describe, expect, it } from "vitest";
import { footerProfileLinks, footerSiteLinks } from "./footer-links";

const SITE = new URL("https://ikili.pro");

describe("footerSiteLinks", () => {
  it("日本語のページではトップ・プロフィール・ブログ・お問い合わせの順に、言語のトップとその節と /blog/ を指す", () => {
    expect(footerSiteLinks("ja").map(({ key, href }) => [key, href])).toEqual([
      ["nav.top", "/ja/"],
      ["nav.about", "/ja/#about"],
      ["nav.blog", "/blog/"],
      ["nav.contact", "/ja/#contact"],
    ]);
  });

  it("英語のページでは言語の接頭辞だけが変わり、ブログは接頭辞の無い /blog/ のままにする", () => {
    expect(footerSiteLinks("en").map(({ href }) => href)).toEqual([
      "/en/",
      "/en/#about",
      "/blog/",
      "/en/#contact",
    ]);
  });
});

describe("footerProfileLinks", () => {
  it("日本語のページでは メールアドレス、PROFILE_LINKS の 5 つ、RSS の順に並べる", () => {
    expect(
      footerProfileLinks("ja", SITE).map(({ label, href }) => [label, href]),
    ).toEqual([
      ["contact@ikili.pro", "mailto:contact@ikili.pro"],
      ["YouTube", "https://www.youtube.com/@LinaTsukusu"],
      ["Twitter(自称X)", "https://x.com/TsukusuLina"],
      ["GitHub", "https://github.com/neverclear86"],
      [
        "Nostr",
        "https://nostter.app/npub1ljnatxkrh9mqzkj5h5pu6s97yk582xzdqp55afcch98rsaadec9sz4g9vt",
      ],
      ["Zenn", "https://zenn.dev/linatsukusu"],
      ["RSS", "/rss.xml"],
    ]);
  });

  it("英語のページでは Twitter のラベルを Twitter (self-proclaimed X) にする", () => {
    expect(footerProfileLinks("en", SITE).map(({ label }) => label)).toContain(
      "Twitter (self-proclaimed X)",
    );
  });

  it("プロフィールは external で target を _blank、rel を me noopener にし、メールと RSS は external でなく target も rel も付けない", () => {
    const links = footerProfileLinks("ja", SITE);
    expect(links.map(({ external }) => external)).toEqual([
      false,
      true,
      true,
      true,
      true,
      true,
      false,
    ]);
    expect(links.map(({ target }) => target)).toEqual([
      undefined,
      "_blank",
      "_blank",
      "_blank",
      "_blank",
      "_blank",
      undefined,
    ]);
    expect(links.map(({ rel }) => rel)).toEqual([
      undefined,
      "me noopener",
      "me noopener",
      "me noopener",
      "me noopener",
      "me noopener",
      undefined,
    ]);
  });

  it.each([
    ["ja", "Twitter(自称X)"],
    ["en", "Twitter (self-proclaimed X)"],
  ] as const)(
    "%s: どの幅でも見せる連絡先は、メールアドレスと %s の 2 つである",
    (lang, twitter) => {
      expect(
        footerProfileLinks(lang, SITE)
          .filter(({ contact }) => contact)
          .map(({ label }) => label),
      ).toEqual(["contact@ikili.pro", twitter]);
    },
  );
});
