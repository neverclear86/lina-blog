import { describe, expect, it } from "vitest";
import { buildTextSite } from "../lib/text-site";
import { DEFAULT_LOCALE, LOCALES } from "./locales";
import { translate, type UiKey, ui, useTranslations } from "./ui";

describe("translate", () => {
  it("日本語を指定すると日本語の文言を返す", () => {
    expect(translate("ja", "nav.skip")).toBe("本文へ移動");
  });

  it("英語を指定すると英語の文言を返す", () => {
    expect(translate("en", "nav.skip")).toBe("Skip to main content");
  });

  it("共有のボタンは Twitter を、日本語で Twitter(自称X)、英語で Twitter (self-proclaimed X) と呼ぶ", () => {
    expect(translate("ja", "articleShare.twitter")).toContain("Twitter(自称X)");
    expect(translate("en", "articleShare.twitter")).toContain(
      "Twitter (self-proclaimed X)",
    );
  });

  it("アドレスをコピーできなかったときの文言は、日本語でも英語でも選んで手でコピーするよう案内する", () => {
    expect(translate("ja", "contact.copyFail")).toBe(
      "コピーできませんでした。アドレスを選んで、手でコピーしてください",
    );
    expect(translate("en", "contact.copyFail")).toBe(
      "Couldn't copy. Select the address and copy it by hand.",
    );
  });

  it("お問い合わせの DM の案内は、リンクの前後の文言が日本語と英語で決めた文になる", () => {
    expect(translate("ja", "top.contact.dmBefore")).toBe("");
    expect(translate("ja", "contact.dm.after")).toBe(
      " の DM でも受け付けています。",
    );
    expect(translate("en", "top.contact.dmBefore")).toBe(
      "You can also send me a DM on ",
    );
    expect(translate("en", "contact.dm.after")).toBe(".");
  });

  it("お問い合わせの「ソッコー確認するね」は日本語にも英語にも無い", () => {
    for (const locale of LOCALES) {
      const entries = Object.entries(ui[locale]);
      expect(entries.map(([key]) => key)).not.toContain("contact.note");
      for (const [, text] of entries) {
        expect(text).not.toMatch(/ソッコー|right away/);
      }
    }
  });

  it("記事が 0 件のときの文言は、テキスト版の記事が 0 件のときの行と同じになる", () => {
    for (const locale of LOCALES) {
      const lines = buildTextSite(
        locale,
        [],
        new URL("https://example.com"),
      ).split("\n");
      expect(lines).toContain(translate(locale, "latest.blog.noPosts"));
    }
  });
});

describe("useTranslations", () => {
  it("日本語を指定すると、キーから日本語の文言を返す関数になる", () => {
    const t = useTranslations("ja");
    expect(t("nav.skip")).toBe("本文へ移動");
    expect(t("nav.about")).toBe("プロフィール");
  });

  it("英語を指定すると、キーから英語の文言を返す関数になる", () => {
    const t = useTranslations("en");
    expect(t("nav.skip")).toBe("Skip to main content");
    expect(t("nav.about")).toBe("About");
  });

  it("言語ごとの関数を続けて作っても、それぞれの言語の文言を返す", () => {
    const tJa = useTranslations("ja");
    const tEn = useTranslations("en");
    expect(tJa("nav.blog")).toBe("ブログ");
    expect(tEn("nav.blog")).toBe("Blog");
  });

  it("すべての言語のすべてのキーで translate と同じ文言を返す", () => {
    const keys = Object.keys(ui[DEFAULT_LOCALE]) as UiKey[];
    for (const locale of LOCALES) {
      const t = useTranslations(locale);
      for (const key of keys) {
        expect(t(key)).toBe(translate(locale, key));
      }
    }
  });
});

describe("記事のコピーのボタン", () => {
  it("アイコンだけのボタンの名前は、日本語でも英語でも何をコピーするかを言う", () => {
    expect(translate("ja", "code.copy.name")).toBe("コードをコピー");
    expect(translate("en", "code.copy.name")).toBe("Copy code");
    expect(translate("ja", "articleShare.copy")).toBe("リンクをコピー");
    expect(translate("en", "articleShare.copy")).toBe("Copy link");
  });

  it("コピーできなかったときの文言は、代わりの方法を案内する", () => {
    expect(translate("ja", "code.copy.fail")).toContain("手でコピー");
    expect(translate("en", "code.copy.fail")).toContain("by hand");
    expect(translate("ja", "articleShare.copyFail")).toContain(
      "アドレスバーから",
    );
    expect(translate("en", "articleShare.copyFail")).toContain(
      "from the address bar",
    );
  });
});

describe("ui", () => {
  it("言語の一覧のすべての言語に既定の言語と同じキーの辞書がある", () => {
    const expected = Object.keys(ui[DEFAULT_LOCALE]).sort();
    for (const locale of LOCALES) {
      expect(Object.keys(ui[locale] ?? {}).sort()).toEqual(expected);
    }
  });
});
