import { describe, expect, it } from "vitest";
import {
  CHOSEN_VIDEOS,
  FIRST_VIDEO,
  thumbnailUrl,
  topVideos,
  watchUrl,
} from "./featured-videos";
import type { YouTubeVideo } from "./youtube-feed";

/** Returns a video of the channel's feed. */
const video = (
  id: string,
  publishedAt: string,
  title = "動画の題",
): YouTubeVideo => ({ id, title, publishedAt: new Date(publishedAt) });

describe("topVideos", () => {
  it("最新の動画だけを、もらった順のまま並べる", () => {
    const list = topVideos([
      video("aaaaaaaaaaa", "2026-12-24T09:00:00Z", "1本目"),
      video("bbbbbbbbbbb", "2026-12-12T21:27:55Z", "2本目"),
      video("ccccccccccc", "2026-11-17T00:00:00Z", "3本目"),
      video("ddddddddddd", "2026-10-20T00:00:00Z", "4本目"),
      video("eeeeeeeeeee", "2026-10-12T00:00:00Z", "5本目"),
    ]);
    expect(list.map(({ title }) => title)).toEqual([
      "1本目",
      "2本目",
      "3本目",
      "4本目",
    ]);
  });

  it("いちばん新しい動画には NEW、ほかには日本時間の公開日を付ける", () => {
    const list = topVideos([
      video("aaaaaaaaaaa", "2026-12-24T09:00:00Z"),
      video("bbbbbbbbbbb", "2026-12-12T21:27:55Z"),
    ]);
    expect(list.slice(0, 2).map(({ mark }) => mark)).toEqual(["NEW", "12.13"]);
  });

  it("題の後ろのハッシュタグと、括弧の内側の空白を落とし、題の中の番号は残す", () => {
    const [first] = topVideos([
      video(
        "aaaaaaaaaaa",
        "2026-12-24T09:00:00Z",
        "【 耐久】危機契約#5で苦しむプログラマ #linatx #shorts",
      ),
    ]);
    expect(first.title).toBe("【耐久】危機契約#5で苦しむプログラマ");
  });

  it("選んである動画が最新に入ったら、短い題を使う", () => {
    const chosen = CHOSEN_VIDEOS[2];
    const [first] = topVideos([
      video(chosen.id, "2026-12-24T09:00:00Z", "長い題"),
    ]);
    expect(first).toEqual({ id: chosen.id, title: chosen.title, mark: "NEW" });
  });

  it("フィードが読めないときや足りないときは、選んである動画で重ならずに埋める", () => {
    expect(topVideos([])).toEqual(CHOSEN_VIDEOS);
    const ids = topVideos([video(FIRST_VIDEO.id, "2026-12-24T09:00:00Z")]).map(
      ({ id }) => id,
    );
    expect(ids).toEqual(CHOSEN_VIDEOS.map(({ id }) => id));
  });
});

describe("動画の URL", () => {
  it("動画のページと、サムネイルの URL を作る", () => {
    expect(watchUrl(FIRST_VIDEO.id)).toBe(
      `https://www.youtube.com/watch?v=${FIRST_VIDEO.id}`,
    );
    expect(thumbnailUrl(FIRST_VIDEO.id, "mqdefault")).toBe(
      `https://i.ytimg.com/vi/${FIRST_VIDEO.id}/mqdefault.jpg`,
    );
  });

  it("選んである動画の ID は、11文字で、重ならない", () => {
    const ids = CHOSEN_VIDEOS.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[\w-]{11}$/);
  });
});
