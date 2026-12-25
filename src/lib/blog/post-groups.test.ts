import { describe, expect, it } from "vitest";
import { postsNewestFirst } from "./latest-posts";
import {
  listPosts,
  seriesPagePaths,
  seriesPartsOf,
  topicPagePaths,
  topicsOf,
} from "./post-groups";

/** A post of day `day` of January. */
const post = (
  slug: string,
  day: number,
  groups: { series?: string; topics?: string[] } = {},
) => ({ data: { slug, date: new Date(Date.UTC(2026, 0, day)), ...groups } });

const part1 = post("part1", 1, { series: "mod攻略", topics: ["minecraft"] });
const diary = post("diary", 2, { topics: ["Minecraft", "猫"] });
const part2 = post("part2", 3, { series: "MOD攻略" });
const part3 = post("part3", 4, { series: "MOD攻略", topics: ["MOD"] });
const posts = [part2, part1, part3, diary];

const series = {
  name: "MOD攻略",
  path: `/blog/series/${encodeURIComponent("mod攻略")}/`,
};

describe("seriesPagePaths", () => {
  it("名前の大文字と小文字だけが違う記事を 1 つのシリーズにし、古い順に渡す", () => {
    expect(seriesPagePaths(posts)).toEqual([
      {
        params: { series: "mod攻略" },
        props: { series, parts: [part1, part2, part3] },
      },
    ]);
  });
});

describe("seriesPartsOf", () => {
  it("その記事のシリーズの記事を古い順に返し、シリーズの無い記事には何も返さない", () => {
    expect(seriesPartsOf(posts, "part2")).toEqual([part1, part2, part3]);
    expect(seriesPartsOf(posts, "diary")).toEqual([]);
  });
});

describe("topicPagePaths", () => {
  it("タグごとに、いちばん新しい記事の書き方の名前と、新しい順の記事を渡す", () => {
    expect(
      topicPagePaths(posts).map(({ params, props }) => [
        params.topic,
        props.topic.name,
        props.posts,
      ]),
    ).toEqual([
      ["mod", "MOD", [part3]],
      ["minecraft", "Minecraft", [diary, part1]],
      ["猫", "猫", [diary]],
    ]);
  });
});

describe("topicsOf", () => {
  it("同じタグを 2 度書いても 1 つにし、URL に使える形のパスを付ける", () => {
    expect(topicsOf({ topics: ["C#", "Ｃ#", "猫"] })).toEqual([
      { name: "Ｃ#", path: "/blog/topics/csharp/" },
      { name: "猫", path: "/blog/topics/%E7%8C%AB/" },
    ]);
    expect(topicsOf({})).toEqual([]);
  });
});

describe("listPosts", () => {
  it("シリーズは、いちばん新しい回だけを残して畳み、番号と全部の回の数を付ける", () => {
    expect(listPosts(postsNewestFirst(posts), posts)).toEqual([
      {
        post: part3,
        series: { ...series, number: 3, count: 3 },
        folded: false,
      },
      { post: part2, series: { ...series, number: 2, count: 3 }, folded: true },
      { post: diary, series: undefined, folded: false },
      { post: part1, series: { ...series, number: 1, count: 3 }, folded: true },
    ]);
  });

  it("一覧に無い回も数に入れる", () => {
    expect(listPosts([part2, part1], posts)).toEqual([
      {
        post: part2,
        series: { ...series, number: 2, count: 3 },
        folded: false,
      },
      { post: part1, series: { ...series, number: 1, count: 3 }, folded: true },
    ]);
  });
});
