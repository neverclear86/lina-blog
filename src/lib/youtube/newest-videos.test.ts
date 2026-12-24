import { describe, expect, it, vi } from "vitest";
import { CHOSEN_VIDEOS } from "./featured-videos";
import { fetchNewestVideos } from "./newest-videos";

/** The characters that the font of the page has in these tests. */
const GLYPHS = "新しい動画の題0123456789";

/** Returns one `<entry>` of the feed of the channel. */
const entry = (id: string, title: string, day: string) => `<entry>
  <yt:videoId>${id}</yt:videoId>
  <title>${title}</title>
  <published>${day}T12:00:00+00:00</published>
</entry>`;

const FEED = [
  entry("aaaaaaaaaaa", "新しい猫の動画", "2026-12-24"),
  entry("bbbbbbbbbbb", "動画の題2", "2026-12-20"),
  entry("ccccccccccc", "動画の題3", "2026-12-10"),
  entry("ddddddddddd", "動画の題4", "2026-12-01"),
  entry("eeeeeeeeeee", "犬の動画", "2026-11-01"),
];

/** Returns a `fetch` stub of YouTube and Google Fonts, and the URLs that it was asked for. */
const internet = ({
  entries = FEED,
  feedStatus = 200,
  thumbnailStatus = 200,
  fontStatus = 200,
} = {}) => {
  const urls: string[] = [];
  const fetchImpl = vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    urls.push(url);
    if (url.startsWith("https://www.youtube.com/feeds/")) {
      return new Response(
        `<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015">${entries.join("")}</feed>`,
        { status: feedStatus },
      );
    }
    if (url.startsWith("https://i.ytimg.com/")) {
      return new Response(null, { status: thumbnailStatus });
    }
    if (url.startsWith("https://fonts.googleapis.com/")) {
      return new Response(
        "src: url(https://fonts.test/a.ttf) format('truetype')",
      );
    }
    return new Response(new Uint8Array([1, 2, 3]), { status: fontStatus });
  });
  return { fetchImpl, urls };
};

describe("fetchNewestVideos", () => {
  it("最新の4本を、新しい順に、画面の形で返す", async () => {
    const { fetchImpl } = internet();
    const newest = await fetchNewestVideos(GLYPHS, fetchImpl);
    expect(newest?.videos).toEqual([
      { id: "aaaaaaaaaaa", title: "新しい猫の動画", mark: "NEW" },
      { id: "bbbbbbbbbbb", title: "動画の題2", mark: "12.20" },
      { id: "ccccccccccc", title: "動画の題3", mark: "12.10" },
      { id: "ddddddddddd", title: "動画の題4", mark: "12.01" },
    ]);
  });

  it("1本目に大きいサムネイルがあるかを返す", async () => {
    const { fetchImpl, urls } = internet({ thumbnailStatus: 404 });
    expect((await fetchNewestVideos(GLYPHS, fetchImpl))?.large).toBe(false);
    expect(urls).toContain(
      "https://i.ytimg.com/vi/aaaaaaaaaaa/maxresdefault.jpg",
    );
    const other = internet();
    expect((await fetchNewestVideos(GLYPHS, other.fetchImpl))?.large).toBe(
      true,
    );
  });

  it("ページの書体に無い文字だけの書体を、題の太さごとに返す", async () => {
    const { fetchImpl, urls } = internet();
    const newest = await fetchNewestVideos(GLYPHS, fetchImpl);
    expect(newest?.fonts).toEqual([
      { weight: 700, range: "U+732b", data: btoa("\x01\x02\x03") },
      { weight: 900, range: "U+732b", data: btoa("\x01\x02\x03") },
    ]);
    expect(
      urls.flatMap((url) => new URL(url).searchParams.get("text") ?? []),
    ).toEqual(["猫", "猫"]);
  });

  it("文字がそろっていれば、書体を取りに行かない", async () => {
    const { fetchImpl, urls } = internet();
    const newest = await fetchNewestVideos(`${GLYPHS}猫`, fetchImpl);
    expect(newest?.fonts).toEqual([]);
    expect(urls.some((url) => url.includes("fonts."))).toBe(false);
  });

  it("書体が取れなくても、動画は返す", async () => {
    const { fetchImpl } = internet({ fontStatus: 500 });
    const newest = await fetchNewestVideos(GLYPHS, fetchImpl);
    expect(newest?.videos).toHaveLength(4);
    expect(newest?.fonts).toEqual([]);
  });

  it("最新が足りなければ、選んである動画で埋める", async () => {
    const { fetchImpl } = internet({ entries: FEED.slice(0, 1) });
    const newest = await fetchNewestVideos(GLYPHS, fetchImpl);
    expect(newest?.videos.map(({ id }) => id)).toEqual([
      "aaaaaaaaaaa",
      ...CHOSEN_VIDEOS.slice(0, 3).map(({ id }) => id),
    ]);
  });

  it("フィードが読めなければ null を返し、ほかへは取りに行かない", async () => {
    const { fetchImpl, urls } = internet({ feedStatus: 500 });
    expect(await fetchNewestVideos(GLYPHS, fetchImpl)).toBeNull();
    expect(urls).toHaveLength(1);
  });
});
