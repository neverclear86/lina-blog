/**
 * Data of the samples in `src/dev/sections/`: the posts, sponsors and table of contents items that
 * the components under test take as props. A file in `src/dev/sections/` imports
 * what its section shows.
 */
import type { ComponentProps } from "astro/types";
import type ArticleToc from "../components/article/ArticleToc.astro";
import type PostNav from "../components/article/PostNav.astro";
import { sponsorNotice } from "../components/article/sponsor-notice";
import type PostRows from "../components/blog/PostRows.astro";
import { listPosts, topicsOf } from "../lib/blog/post-groups";

// Sponsors for the notice samples: one with a URL of another site, whose name is a link that
// opens in a new tab; one with a URL on this site, whose name is a link that does not; and one
// without a URL.
export const sampleNotices = [
  { name: "サンプル株式会社", url: "https://example.com/" },
  { name: "サンプル株式会社", url: "https://ikili.pro/" },
  { name: "サンプル株式会社" },
]
  .map(sponsorNotice)
  .filter((notice) => notice !== undefined);

// Posts for the samples of the links to the posts next to a post: a short title, and a title that
// wraps to three lines or more at 390px.
export const samplePrevPost: ComponentProps<typeof PostNav>["prev"] = {
  data: { title: "短い題", slug: "sample-post-short" },
};
export const sampleNextPost: ComponentProps<typeof PostNav>["next"] = {
  data: {
    title:
      "Cloudflare Workersで静的なページとAPIを同じWorkerから配信し、最新の動画の取得まで1つにまとめた構成の記録",
    slug: "sample-post-long-title",
  },
};

// Topics for the samples of the end of an article.
export const sampleTopics = topicsOf({
  topics: ["Minecraft", "MOD", "長い名前のタグも途中で切らずに折り返して出す"],
});

// Where the samples of the support buttons send money: nobody's.
export const sampleLightningAddress = "sample@example.com";
export const sampleSponsorsUrl = "https://github.com/sponsors/example";

// Items for the table of contents samples: the last has a long text with a word that has no
// break, to show that an item wraps and never pushes the window wider.
export const sampleToc: ComponentProps<typeof ArticleToc>["items"] = [
  { slug: "article-toc", text: "なぜ公開するのか" },
  { slug: "article-toc", text: "READMEを本気で書く" },
  {
    slug: "article-toc",
    text: "長い見出しは折り返される。区切りの無い語も supercalifragilisticexpialidocious",
  },
  { slug: "article-toc", text: "おわりに" },
];

// Posts for the post rows samples: the first one, which is large, with a description, a title that
// wraps to three lines or more at 390px, two tags, a sponsor, and a series of three parts, which takes
// one row. They are not in date order, to show that the rows keep the order they are given.
type SamplePost = ComponentProps<typeof PostRows>["rows"][number]["post"];

const samplePosts: SamplePost[] = [
  {
    data: {
      title: "サイトをAstroで作り直した話",
      slug: "sample-post-site",
      date: new Date("2026-09-20"),
      tags: ["技術"],
      description:
        "トップページに合わせて、記事の一覧と記事のページを読みやすく作り直した記録。",
    },
  },
  {
    data: {
      title:
        "Cloudflare Workersで静的なページとAPIを同じWorkerから配信し、最新の動画の取得まで1つにまとめた構成の記録",
      slug: "sample-post-long-title",
      date: new Date("2026-09-12"),
      tags: ["技術", "日記"],
      description: "行には出ない説明",
    },
  },
  {
    data: {
      title: "配信の機材を少しずつ入れ替えた一週間",
      slug: "sample-post-diary",
      date: new Date("2026-08-20"),
      tags: ["日記"],
      description: "行には出ない説明",
    },
  },
  {
    data: {
      title: "キーボードを提供していただいたので使ってみた",
      slug: "sample-post-sponsor",
      date: new Date("2026-08-28"),
      tags: ["技術"],
      sponsor: { name: "サンプル株式会社" },
      description: "行には出ない説明",
    },
  },
  {
    data: {
      title: "短い題",
      slug: "sample-post-short",
      date: new Date("2026-08-01"),
      tags: ["技術"],
      description: "行には出ない説明",
    },
  },
];

/** The parts of a series, from the first one on. The last title wraps at 390px. */
export const sampleParts: SamplePost[] = [
  "拠点を作る",
  "鉱石を倍にする",
  "ネザーへ行く前に、弾薬と食料の自動化まで済ませておく",
].map((title, index) => ({
  data: {
    title,
    slug: `sample-part-${index + 1}`,
    date: new Date(Date.UTC(2026, 6, index + 1)),
    tags: ["日記"],
    series: "MODパック攻略",
    description: "行には出ない説明",
  },
}));

const sampleListed = [...samplePosts, ...sampleParts.toReversed()];
export const sampleRows = listPosts(sampleListed, sampleListed);
export const samplePartRows = listPosts(sampleParts, sampleParts);
