import { bech32 } from "@scure/base";
import { describe, expect, it } from "vitest";
import { lightningQrText, lightningUri } from "./lightning-address";

/** Returns the URL in the LNURL of a `lightning:` link. */
function urlOf(uri: string): string {
  const { prefix, words } = bech32.decode(
    uri.replace(/^lightning:/i, "") as `${string}1${string}`,
    false,
  );
  expect(prefix).toBe("lnurl");
  return new TextDecoder().decode(bech32.fromWords(words));
}

describe("lightningUri", () => {
  it("LUD-01 の例の文字列と同じ符号化をする", () => {
    const example =
      "LNURL1DP68GURN8GHJ7UM9WFMXJCM99E3K7MF0V9CXJ0M385EKVCENXC6R2C35XVUKXEFCV5MKVV34X5EKZD3EV56NYD3HXQURZEPEXEJXXEPNXSCRVWFNV9NXZCN9XQ6XYEFHVGCXXCMYXYMNSERXFQ5FNS";
    expect(urlOf(example)).toBe(
      "https://service.com/api?q=3fc3645b439ce8e7f2553a69e5267081d96dcd340693afabe04be7b0ccd178df",
    );
  });

  it("LUD-16 の URL を bech32 の LNURL にした、小文字の lightning: のリンクを返す", () => {
    const uri = lightningUri("sample@example.com");
    expect(uri).toMatch(/^lightning:lnurl1[02-9ac-hj-np-z]+$/);
    expect(urlOf(uri)).toBe("https://example.com/.well-known/lnurlp/sample");
  });

  it("bech32 の 90 文字を超えるアドレスも符号化する", () => {
    const user = "a".repeat(80);
    const uri = lightningUri(`${user}@pay.example.com`);
    expect(uri.length).toBeGreaterThan(100);
    expect(urlOf(uri)).toBe(
      `https://pay.example.com/.well-known/lnurlp/${user}`,
    );
  });

  it.each([
    [
      "a-z0-9-_. と + のユーザー名",
      "a.b-c_9+tag@example.com",
      "https://example.com/.well-known/lnurlp/a.b-c_9+tag",
    ],
    [
      "大文字のドメインは小文字にする",
      "sample@Example.COM",
      "https://example.com/.well-known/lnurlp/sample",
    ],
    [
      "ハイフンと Punycode のドメイン",
      "sample@my-pay.xn--p1ai",
      "https://my-pay.xn--p1ai/.well-known/lnurlp/sample",
    ],
  ])("%s を受け付ける", (_name, address, url) => {
    expect(urlOf(lightningUri(address))).toBe(url);
  });

  it.each([
    ["空", ""],
    ["@ が無い", "example.com"],
    ["@ が 2 つ", "a@b@example.com"],
    ["ユーザー名が空", "@example.com"],
    ["ユーザー名の大文字", "Sample@example.com"],
    ["ユーザー名の /", "a/b@example.com"],
    ["前後の空白", " sample@example.com"],
    ["末尾の改行", "sample@example.com\n"],
    ["ドメインが空", "sample@"],
    ["点の無いドメイン", "sample@localhost"],
    ["空のラベル", "sample@example..com"],
    ["ハイフンで始まるラベル", "sample@-example.com"],
    ["64 文字のラベル", `sample@${"a".repeat(64)}.com`],
    ["253 文字を超えるドメイン", `sample@${"a.".repeat(126)}com`],
    ["ポート", "sample@example.com:8080"],
    ["パス", "sample@example.com/x"],
    ["IP アドレス", "sample@192.0.2.1"],
    ["日本語のドメイン", "sample@例え.jp"],
  ])("%s のアドレスは RangeError を投げる", (_name, address) => {
    expect(() => lightningUri(address)).toThrow(
      new RangeError(`Invalid Lightning address: ${address}`),
    );
  });
});

describe("lightningQrText", () => {
  it("同じリンクを、QR の英数字モードに入る大文字だけで返す", () => {
    const text = lightningQrText("sample@example.com");
    expect(text).toMatch(/^LIGHTNING:LNURL1[0-9A-Z]+$/);
    expect(text.toLowerCase()).toBe(lightningUri("sample@example.com"));
  });
});
