import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchLatestVideos,
  hasLargeThumbnail,
  parseYouTubeFeed,
} from "./youtube-feed";

const FEED =
  "https://www.youtube.com/feeds/videos.xml?channel_id=UCxkOLgdNumvVIQqn5ps_bJA";

/** Returns one `<entry>` nested as in the channel's real feed. */
const entry = ({
  id = "AAAAAAAAAAA",
  title = "動画の題",
  published = "2026-09-01T12:00:00+00:00",
  views = "84",
  path = `watch?v=${id}`,
  statistics = true,
}: {
  id?: string;
  title?: string;
  published?: string;
  views?: string;
  path?: string;
  statistics?: boolean;
} = {}) => `
  <entry>
    <id>yt:video:${id}</id>
    <yt:videoId>${id}</yt:videoId>
    <yt:channelId>UCxkOLgdNumvVIQqn5ps_bJA</yt:channelId>
    <title>${title}</title>
    <link rel="alternate" href="https://www.youtube.com/${path}"/>
    <author>
      <name>創好リナ</name>
      <uri>https://www.youtube.com/channel/UCxkOLgdNumvVIQqn5ps_bJA</uri>
    </author>
    <published>${published}</published>
    <updated>${published}</updated>
    <media:group>
      <media:title>${title}</media:title>
      <media:content url="https://www.youtube.com/v/${id}?version=3" type="application/x-shockwave-flash" width="640" height="390"/>
      <media:thumbnail url="https://i4.ytimg.com/vi/${id}/hqdefault.jpg" width="480" height="360"/>
      <media:description>説明</media:description>
      <media:community>
        <media:starRating count="3" average="5.00" min="1" max="5"/>
        ${statistics ? `<media:statistics views="${views}"/>` : ""}
      </media:community>
    </media:group>
  </entry>`;

/** Wraps entries in a `<feed>` with the three namespaces of the real feed. */
const feed = (...entries: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
  <link rel="self" href="${FEED}"/>
  <id>yt:channel:xkOLgdNumvVIQqn5ps_bJA</id>
  <title>創好リナ</title>
  ${entries.join("")}
</feed>`;

const ids = (videos: { id: string }[] | null) =>
  videos?.map((video) => video.id);

describe("parseYouTubeFeed", () => {
  it("entry を ID・タイトル・公開日時に変える", () => {
    expect(
      parseYouTubeFeed(feed(entry({ id: "abcDEF_12-3", title: "A &amp; B" }))),
    ).toEqual([
      {
        id: "abcDEF_12-3",
        title: "A & B",
        publishedAt: new Date("2026-09-01T12:00:00Z"),
      },
    ]);
  });

  it("視聴回数が 0 の entry（配信予定）を除く", () => {
    const videos = parseYouTubeFeed(
      feed(
        entry({ id: "upcoming000", views: "0" }),
        entry({ id: "watched0001", views: "1" }),
      ),
    );
    expect(ids(videos)).toEqual(["watched0001"]);
  });

  it("ショートを除く", () => {
    const videos = parseYouTubeFeed(
      feed(
        entry({ id: "short000001", path: "shorts/short000001" }),
        entry({ id: "video000001" }),
      ),
    );
    expect(ids(videos)).toEqual(["video000001"]);
  });

  it("説明にショートの URL があるだけの動画は載せる", () => {
    const videos = parseYouTubeFeed(
      feed(
        entry({ id: "video000001" }).replace(
          "説明",
          "https://www.youtube.com/shorts/short000001 &lt;entry&gt;",
        ),
      ),
    );
    expect(ids(videos)).toEqual(["video000001"]);
  });

  it("公開日時の新しい順に並べる", () => {
    const videos = parseYouTubeFeed(
      feed(
        entry({ id: "middle00001", published: "2026-09-02T00:00:00+00:00" }),
        entry({ id: "oldest00001", published: "2026-09-01T00:00:00+00:00" }),
        entry({ id: "newest00001", published: "2026-09-03T00:00:00+00:00" }),
      ),
    );
    expect(ids(videos)).toEqual(["newest00001", "middle00001", "oldest00001"]);
  });

  it("entry が 1 件でも配列で返す", () => {
    expect(ids(parseYouTubeFeed(feed(entry())))).toEqual(["AAAAAAAAAAA"]);
  });

  it("entry が無い feed は空の配列を返す", () => {
    expect(parseYouTubeFeed(feed())).toEqual([]);
  });

  it("属性も子も無い feed は空の配列を返す", () => {
    expect(parseYouTubeFeed("<feed></feed>")).toEqual([]);
  });

  it("media:statistics の無い entry は載せる", () => {
    expect(ids(parseYouTubeFeed(feed(entry({ statistics: false }))))).toEqual([
      "AAAAAAAAAAA",
    ]);
  });

  it("ID・タイトル・公開日時が読めない entry を飛ばす", () => {
    const videos = parseYouTubeFeed(
      feed(
        entry({ id: "too-short" }),
        entry({ id: "emptyTitle1", title: "" }),
        entry({ id: "badDate0001", published: "not a date" }),
        entry({ id: "valid000001" }),
      ),
    );
    expect(ids(videos)).toEqual(["valid000001"]);
  });

  it("数字だけのタイトルも文字列で返す", () => {
    expect(parseYouTubeFeed(feed(entry({ title: "2026" })))?.[0]?.title).toBe(
      "2026",
    );
  });

  it("タイトルの文字参照を元の文字に戻す", () => {
    const title =
      "&lt;b&gt; &quot;a&quot; &apos;b&#39; &#x732B;&#128049; &amp;lt; &nope; &#x110000;";
    expect(parseYouTubeFeed(feed(entry({ title })))?.[0]?.title).toBe(
      "<b> \"a\" 'b' 猫🐱 &lt; &nope; &#x110000;",
    );
  });

  it("途中で切れた feed は null を返す", () => {
    const whole = feed(entry(), entry());
    expect(parseYouTubeFeed("<feed><entry></feed>")).toBeNull();
    for (let end = whole.length - 1; end > 0; end -= 7) {
      expect(parseYouTubeFeed(whole.slice(0, end))).toBeNull();
    }
  });

  it("feed の要素が無い XML は null を返す", () => {
    expect(parseYouTubeFeed("<html></html>")).toBeNull();
  });
});

describe("fetchLatestVideos", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Returns a `fetch` stub that answers with `body`. */
  const stubFetch = (body: string) =>
    vi.fn<typeof fetch>(async () => new Response(body));

  it("チャンネルの RSS だけを、古い写しが返らないよう時刻を付けて取得し、新しい順に limit 件を返す", async () => {
    vi.useFakeTimers({ now: 1798113600000 });
    const fetchImpl = stubFetch(
      feed(
        entry({ id: "oldest00001", published: "2026-09-01T00:00:00+00:00" }),
        entry({ id: "newest00001", published: "2026-09-03T00:00:00+00:00" }),
      ),
    );
    const result = await fetchLatestVideos({ limit: 1 }, fetchImpl);
    expect(result.ok && ids(result.videos)).toEqual(["newest00001"]);
    expect(fetchImpl.mock.calls.map(([input]) => input)).toEqual([
      `${FEED}&t=1798113600000`,
    ]);
  });

  it("ネットワークの失敗は unavailable を返す", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await fetchLatestVideos({ limit: 3 }, fetchImpl)).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("2xx でない応答は unavailable を返す", async () => {
    const fetchImpl = vi.fn<typeof fetch>(
      async () => new Response(feed(entry()), { status: 500 }),
    );
    expect(await fetchLatestVideos({ limit: 3 }, fetchImpl)).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("解析できない本文は invalid-feed を返す", async () => {
    expect(await fetchLatestVideos({ limit: 3 }, stubFetch("<feed>"))).toEqual({
      ok: false,
      reason: "invalid-feed",
    });
  });

  it("本文の読み出しが失敗しても unavailable を返す", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      const res = new Response(feed(entry()));
      vi.spyOn(res, "text").mockRejectedValue(new TypeError("terminated"));
      return res;
    });
    expect(await fetchLatestVideos({ limit: 3 }, fetchImpl)).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });

  it("10 秒で応答が無ければ打ち切って unavailable を返す", async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn<typeof fetch>(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        }),
    );
    let settled = false;
    const pending = fetchLatestVideos({ limit: 3 }, fetchImpl).then(
      (result) => {
        settled = true;
        return result;
      },
    );
    await vi.advanceTimersByTimeAsync(9_999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(true);
    expect(await pending).toEqual({ ok: false, reason: "unavailable" });
  });
});

describe("hasLargeThumbnail", () => {
  it("大きいサムネイルがあるかを、中身を取らずに確かめる", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(null));
    expect(await hasLargeThumbnail("AAAAAAAAAAA", fetchImpl)).toBe(true);
    expect(fetchImpl.mock.calls[0]).toMatchObject([
      "https://i.ytimg.com/vi/AAAAAAAAAAA/maxresdefault.jpg",
      { method: "HEAD" },
    ]);
  });

  it("無いときも、つながらないときも false を返す", async () => {
    const missing = vi.fn<typeof fetch>(
      async () => new Response(null, { status: 404 }),
    );
    expect(await hasLargeThumbnail("AAAAAAAAAAA", missing)).toBe(false);
    const down = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await hasLargeThumbnail("AAAAAAAAAAA", down)).toBe(false);
  });
});
