import { describe, expect, it } from "vitest";
import { footerLinks } from "./footer-links";

const SITE = new URL("https://ikili.pro");

describe("footerLinks", () => {
  it("日本語のページでは、PROFILE_LINKS の 5 つ、RSS の順に並べる", () => {
    expect(
      footerLinks("ja", SITE).map(({ id, label, href }) => [id, label, href]),
    ).toEqual([
      ["youtube", "YouTube", "https://www.youtube.com/@LinaTsukusu"],
      ["twitter", "Twitter(自称X)", "https://x.com/TsukusuLina"],
      ["github", "GitHub", "https://github.com/neverclear86"],
      [
        "nostr",
        "Nostr",
        "https://nostter.app/npub1ljnatxkrh9mqzkj5h5pu6s97yk582xzdqp55afcch98rsaadec9sz4g9vt",
      ],
      ["zenn", "Zenn", "https://zenn.dev/linatsukusu"],
      ["rss", "RSS", "/rss.xml"],
    ]);
  });

  it("英語のページでは Twitter の名前だけが Twitter (self-proclaimed X) に変わる", () => {
    const ja = footerLinks("ja", SITE);
    const en = footerLinks("en", SITE);
    expect(en.map(({ href }) => href)).toEqual(ja.map(({ href }) => href));
    expect(
      en.filter(({ label }, i) => label !== ja[i].label).map((l) => l.label),
    ).toEqual(["Twitter (self-proclaimed X)"]);
  });

  it("プロフィールは external で target を _blank、rel を me noopener にし、RSS は external でなく target も rel も付けない", () => {
    const links = footerLinks("ja", SITE);
    const rss = links.at(-1);
    expect(links.slice(0, -1)).toHaveLength(5);
    for (const { id, external, target, rel } of links.slice(0, -1)) {
      expect([external, target, rel], id).toEqual([
        true,
        "_blank",
        "me noopener",
      ]);
    }
    expect(rss?.external).toBe(false);
    expect(rss?.target).toBeUndefined();
    expect(rss?.rel).toBeUndefined();
  });
});
