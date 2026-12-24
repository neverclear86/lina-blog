import { describe, expect, it, vi } from "vitest";
import { loadTrueType, truetypeUrlFromCss } from "./google-font";

const TTF_URL = "https://fonts.gstatic.com/s/example/v1/font.ttf";

/** A stylesheet as Google answers a request without a browser `User-Agent`. */
const TRUETYPE_CSS = `@font-face {
  font-family: 'Example';
  font-style: normal;
  font-weight: 400;
  src: url(${TTF_URL}) format('truetype');
}`;

/** A stylesheet as Google answers a browser: WOFF2 files split by `unicode-range`. */
const WOFF2_CSS = `/* [0] */
@font-face {
  font-family: 'Example';
  font-style: normal;
  font-weight: 400;
  src: url(https://fonts.gstatic.com/s/example/v1/chunk0.woff2) format('woff2');
  unicode-range: U+0020-007E;
}`;

describe("truetypeUrlFromCss", () => {
  it("TrueType の src の URL を取り出す", () => {
    expect(truetypeUrlFromCss(TRUETYPE_CSS)).toBe(TTF_URL);
  });

  it("WOFF2 だけの CSS には null を返す", () => {
    expect(truetypeUrlFromCss(WOFF2_CSS)).toBeNull();
  });
});

describe("loadTrueType", () => {
  const FACE = { family: "Zen Kaku Gothic New", weight: 900 };

  /** Returns a `fetch` stub that answers the font file with `fontStatus` and a stylesheet otherwise. */
  const stubFetch = ({
    css = TRUETYPE_CSS,
    cssStatus = 200,
    fontStatus = 200,
  } = {}) =>
    vi.fn<typeof fetch>(async (input) =>
      String(input) === TTF_URL
        ? new Response(new Uint8Array([0, 1, 0, 0]), { status: fontStatus })
        : new Response(css, { status: cssStatus }),
    );

  it("CSS を引き、その TrueType の中身を返す", async () => {
    const fetchImpl = stubFetch();
    const file = await loadTrueType(FACE, fetchImpl);
    expect([...new Uint8Array(file)]).toEqual([0, 1, 0, 0]);
    expect(fetchImpl.mock.calls.map(([input]) => String(input))).toEqual([
      "https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@900",
      TTF_URL,
    ]);
  });

  it("文字を渡すと、その文字だけの書体を頼む", async () => {
    const fetchImpl = stubFetch();
    await loadTrueType({ ...FACE, text: "猫&犬" }, fetchImpl);
    const url = new URL(String(fetchImpl.mock.calls[0][0]));
    expect(url.searchParams.get("text")).toBe("猫&犬");
    expect(url.searchParams.get("family")).toBe("Zen Kaku Gothic New:wght@900");
  });

  it("ブラウザーの User-Agent を付けずに引く", async () => {
    const fetchImpl = stubFetch();
    await loadTrueType(FACE, fetchImpl);
    expect(fetchImpl.mock.calls.length).toBe(2);
    expect(fetchImpl.mock.calls.every((args) => args.length === 1)).toBe(true);
  });

  it("CSS の応答が 2xx でなければ投げる", async () => {
    await expect(
      loadTrueType(FACE, stubFetch({ cssStatus: 500 })),
    ).rejects.toThrow("500");
  });

  it("CSS に TrueType が無ければ投げる", async () => {
    await expect(
      loadTrueType(FACE, stubFetch({ css: WOFF2_CSS })),
    ).rejects.toThrow("no TrueType");
  });

  it("フォントの応答が 2xx でなければ投げる", async () => {
    await expect(
      loadTrueType(FACE, stubFetch({ fontStatus: 404 })),
    ).rejects.toThrow("404");
  });
});
