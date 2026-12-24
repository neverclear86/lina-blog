/**
 * The articles that Lina wrote on Zenn before this blog, newest first. The top page fills its list
 * with them while the blog has fewer posts than the list shows (`topArticles` in `./top-articles`).
 *
 * Posts of this blog that the publishing Worker also sends to Zenn do not belong here, or they
 * would show up twice.
 */
export interface ZennArticle {
  title: string;
  url: string;
  /** When the article was published. */
  date: Date;
}

export const ZENN_ARTICLES: readonly ZennArticle[] = [
  {
    title: "オレオレCodespacesで快適なお外開発",
    url: "https://zenn.dev/linatsukusu/articles/myself-codespaces",
    date: new Date("2023-12-22T17:37:03Z"),
  },
  {
    title: "Nodeで公式API使わずYoutubeLiveのチャットを取得するやつv2を公開した",
    url: "https://zenn.dev/linatsukusu/articles/youtube-chat-v2",
    date: new Date("2021-12-24T15:46:27Z"),
  },
  {
    title: "え？プログラミングは面倒くさそう？君、プログラマ向いてるよ",
    url: "https://zenn.dev/linatsukusu/articles/programmer-is-lazy",
    date: new Date("2020-09-20T16:10:52Z"),
  },
];
