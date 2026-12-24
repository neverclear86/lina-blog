import { describe, expect, it } from "vitest";
import {
  FIRST_VIDEO,
  MORE_VIDEOS,
  thumbnailUrl,
  topVideos,
  watchUrl,
} from "./featured-videos";

describe("topVideos", () => {
  it("いちばん新しい動画を先頭に置き、残りを選んである動画で3本にする", () => {
    const list = topVideos({ id: "abcdefghijk", title: "新しい動画" });
    expect(list).toHaveLength(3);
    expect(list[0]).toEqual({
      id: "abcdefghijk",
      title: "新しい動画",
      length: "NEW",
    });
    expect(list.slice(1)).toEqual(MORE_VIDEOS.slice(0, 2));
  });

  it("題の後ろのハッシュタグを落とし、題の中の番号は残す", () => {
    const [video] = topVideos({
      id: "abcdefghijk",
      title: "危機契約#5で苦しむプログラマ #linatx #shorts",
    });
    expect(video.title).toBe("危機契約#5で苦しむプログラマ");
  });

  it("フィードが読めないときと、新しい動画がもう選んである動画のときは、選んである動画だけを並べる", () => {
    expect(topVideos(undefined)).toEqual(MORE_VIDEOS);
    for (const { id, title } of [FIRST_VIDEO, ...MORE_VIDEOS]) {
      expect(topVideos({ id, title })).toEqual(MORE_VIDEOS);
    }
  });
});

describe("動画の URL", () => {
  it("動画のページと、サムネイルの URL を作る。新しい動画だけは JPEG にする", () => {
    expect(watchUrl(FIRST_VIDEO.id)).toBe(
      `https://www.youtube.com/watch?v=${FIRST_VIDEO.id}`,
    );
    expect(thumbnailUrl(FIRST_VIDEO, "mqdefault")).toBe(
      `https://i.ytimg.com/vi_webp/${FIRST_VIDEO.id}/mqdefault.webp`,
    );
    const [newest] = topVideos({ id: "aaaaaaaaaaa", title: "新しい動画" });
    expect(thumbnailUrl(newest, "maxresdefault")).toBe(
      "https://i.ytimg.com/vi/aaaaaaaaaaa/maxresdefault.jpg",
    );
  });

  it("選んである動画の ID は、11文字で、重ならない", () => {
    const ids = [FIRST_VIDEO, ...MORE_VIDEOS].map((video) => video.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[\w-]{11}$/);
  });
});
