import type { MarkdownHeading } from "astro";
import { describe, expect, it } from "vitest";
import { translate } from "../../i18n/ui";
import {
  adjacentPosts,
  blogListText,
  blogPostPaths,
  blogPostToc,
  blogTagPagePaths,
  readingMinutes,
  tagFilterLinks,
} from "./blog-pages";

/** A post as `adjacentPosts` needs it: a slug and a date in `YYYY-MM-DD`. */
function post(slug: string, date: string) {
  return { data: { slug, date: new Date(date) } };
}

describe("blogTagPagePaths", () => {
  it("記事が無くても、技術・日記の 2 つのタグのページをこの順に出す", () => {
    expect(blogTagPagePaths()).toEqual([
      { params: { tag: "tech" }, props: { tag: "技術" } },
      { params: { tag: "diary" }, props: { tag: "日記" } },
    ]);
  });
});

describe("blogListText", () => {
  it("/blog/ は題に「ブログ」、副題に「記事一覧」を出す", () => {
    const text = blogListText(undefined);
    expect(translate("ja", text.title)).toBe("ブログ");
    expect(translate("ja", text.subtitle)).toBe("記事一覧");
    expect(translate("ja", text.noPosts)).toBe("まだ記事はありません。");
  });

  it("タグのページは副題を題にも使い、0 件の文にタグの名前を入れる", () => {
    const text = blogListText("技術");
    expect(translate("ja", text.title)).toBe("技術の記事");
    expect(translate("ja", text.subtitle)).toBe("技術の記事");
    expect(translate("ja", text.noPosts)).toBe("技術の記事はまだありません。");
  });

  it("2 つのタグの副題と 0 件の文はそれぞれのタグの名前を含む", () => {
    expect(
      (["技術", "日記"] as const).map((tag) => {
        const { subtitle, noPosts } = blogListText(tag);
        return [translate("ja", subtitle), translate("ja", noPosts)];
      }),
    ).toEqual([
      ["技術の記事", "技術の記事はまだありません。"],
      ["日記の記事", "日記の記事はまだありません。"],
    ]);
  });
});

describe("tagFilterLinks", () => {
  it("すべて・技術・日記の順に、/blog/ とタグのページを指す", () => {
    expect(
      tagFilterLinks(undefined).map(({ key, href }) => [
        translate("ja", key),
        href,
      ]),
    ).toEqual([
      ["すべて", "/blog/"],
      ["技術", "/blog/tags/tech/"],
      ["日記", "/blog/tags/diary/"],
    ]);
  });

  it("/blog/ ではすべてだけを現在地にする", () => {
    expect(
      tagFilterLinks(undefined)
        .filter((link) => link.current)
        .map((link) => link.href),
    ).toEqual(["/blog/"]);
  });

  it("タグのページではそのタグだけを現在地にする", () => {
    expect(
      tagFilterLinks("日記")
        .filter((link) => link.current)
        .map((link) => link.href),
    ).toEqual(["/blog/tags/diary/"]);
  });
});

describe("blogPostPaths", () => {
  it("記事 1 件につき /blog/<slug>/ の経路を 1 件、記事の順に出し、記事を props に渡す", () => {
    const first = {
      data: { slug: "first-post-slug", date: new Date("2026-01-01") },
    };
    const second = {
      data: { slug: "second-post-slug", date: new Date("2026-02-01") },
    };
    const paths = blogPostPaths([first, second]);
    expect(paths.map((path) => path.params)).toEqual([
      { slug: "first-post-slug" },
      { slug: "second-post-slug" },
    ]);
    expect(paths[0]?.props.post).toBe(first);
    expect(paths[1]?.props.post).toBe(second);
  });

  it("記事が 0 件なら経路も 0 件にする", () => {
    expect(blogPostPaths([])).toEqual([]);
  });

  it("props に、その記事の 1 つ古い記事を prev、1 つ新しい記事を next として渡す", () => {
    const middle = post("middle", "2026-01-01");
    const newest = post("newest", "2026-02-01");
    const oldest = post("oldest", "2025-12-01");
    const paths = blogPostPaths([middle, newest, oldest]);
    expect(paths.map((path) => [path.props.prev, path.props.next])).toEqual([
      [oldest, newest],
      [middle, undefined],
      [undefined, middle],
    ]);
  });

  it("シリーズの記事は、前後もシリーズの中から選び、parts に全部の回を古い順に渡す", () => {
    const part = (slug: string, date: string) => ({
      data: { slug, date: new Date(date), series: "攻略" },
    });
    const first = part("first", "2026-01-01");
    const other = post("other", "2026-01-02");
    // Two parts on one day keep the order of the list, the newer one first.
    const third = part("third", "2026-01-03");
    const second = part("second", "2026-01-03");
    const paths = blogPostPaths([third, second, other, first]);
    const parts = [first, second, third];
    expect(paths.map((path) => path.props)).toEqual([
      { post: third, parts, prev: second, next: undefined },
      { post: second, parts, prev: first, next: third },
      { post: other, parts: [], prev: first, next: second },
      { post: first, parts, prev: undefined, next: second },
    ]);
  });
});

describe("adjacentPosts", () => {
  const middle = post("middle", "2026-01-01");
  const oldest = post("oldest", "2025-12-01");
  const newest = post("newest", "2026-02-01");

  it("中ほどの記事は、1 つ古い記事を prev、1 つ新しい記事を next にする", () => {
    expect(adjacentPosts([middle, oldest, newest], "middle")).toEqual({
      prev: oldest,
      next: newest,
    });
  });

  it("最古の記事は prev が無く、next は 1 つ新しい記事にする", () => {
    expect(adjacentPosts([middle, oldest, newest], "oldest")).toEqual({
      prev: undefined,
      next: middle,
    });
  });

  it("最新の記事は next が無く、prev は 1 つ古い記事にする", () => {
    expect(adjacentPosts([middle, oldest, newest], "newest")).toEqual({
      prev: middle,
      next: undefined,
    });
  });

  it("記事が 1 件なら prev も next も無い", () => {
    expect(adjacentPosts([middle], "middle")).toEqual({
      prev: undefined,
      next: undefined,
    });
  });

  it("同じ日付の記事は postsNewestFirst と同じく posts の順で、先の記事を新しい側にする", () => {
    const first = post("first", "2026-01-01");
    const second = post("second", "2026-01-01");
    expect(adjacentPosts([first, second], "first")).toEqual({
      prev: second,
      next: undefined,
    });
    expect(adjacentPosts([first, second], "second")).toEqual({
      prev: undefined,
      next: first,
    });
  });

  it("posts に無い slug には prev も next も無い", () => {
    expect(adjacentPosts([middle, oldest, newest], "missing")).toEqual({
      prev: undefined,
      next: undefined,
    });
  });

  it("posts を並べ替えない", () => {
    const posts = [middle, oldest, newest];
    adjacentPosts(posts, "middle");
    expect(posts).toEqual([middle, oldest, newest]);
  });
});

describe("readingMinutes", () => {
  const chars = (n: number) => "あ".repeat(n);
  const fence = "`".repeat(3);

  it("500 字までは 1 分、501 字から 2 分にする", () => {
    expect(
      [499, 500, 501, 1000, 1001].map((n) => readingMinutes(chars(n))),
    ).toEqual([1, 1, 2, 2, 3]);
  });

  it("本文が空か無いときは 1 分にする", () => {
    expect([readingMinutes(""), readingMinutes(undefined)]).toEqual([1, 1]);
  });

  it("空白、全角の空白、改行は数えない", () => {
    expect(readingMinutes(`${chars(250)} 　\n\r\n\t${chars(250)}`)).toBe(1);
    expect(readingMinutes(`${chars(500)} あ`)).toBe(2);
  });

  it("コードポイント 1 つを 1 字と数える（絵文字や𠮷を 2 字にしない）", () => {
    expect(readingMinutes("𠮷".repeat(500))).toBe(1);
    expect(readingMinutes(`${"𠮷".repeat(500)}😀`)).toBe(2);
  });

  it("バッククォートのフェンスのコードブロックは、フェンスの行ごと数えない", () => {
    const body = [chars(500), `${fence}ts`, chars(2000), fence, ""].join("\n");
    expect(readingMinutes(body)).toBe(1);
  });

  it("チルダのフェンスのコードブロックも数えない", () => {
    const body = [chars(500), "~~~", chars(2000), "~~~", ""].join("\n");
    expect(readingMinutes(body)).toBe(1);
  });

  it("閉じていないフェンスは本文の終わりまでコードとして数えない", () => {
    const body = [chars(500), fence, chars(2000), ""].join("\n");
    expect(readingMinutes(body)).toBe(1);
  });

  it("開いたフェンスより短いフェンスと別の文字のフェンスでは閉じず、同じ長さ以上で閉じる", () => {
    const body = [
      `${"`".repeat(4)}md`,
      fence,
      "~~~~",
      chars(2000),
      "`".repeat(5),
      chars(501),
    ].join("\n");
    expect(readingMinutes(body)).toBe(2);
  });

  it("コードブロックの後の本文は数える", () => {
    const body = [fence, chars(2000), fence, chars(501)].join("\n");
    expect(readingMinutes(body)).toBe(2);
  });

  it("同じ行で閉じるバッククォート 3 つのインラインコードはフェンスにしない", () => {
    const body = [`${fence}コード${fence}`, chars(500)].join("\n");
    expect(readingMinutes(body)).toBe(2);
  });

  it("フェンスの外のインラインコードと Markdown の記号は数える", () => {
    const body = [`## ${chars(496)}`, "`a`"].join("\n");
    expect(readingMinutes(body)).toBe(2);
  });
});

/** A heading as `render()` returns it. */
function heading(depth: number, slug: string, text: string): MarkdownHeading {
  return { depth, slug, text };
}

describe("blogPostToc", () => {
  it("depth が 2 の見出しだけを slug と text にして、記事の順に返す", () => {
    expect(
      blogPostToc([
        heading(1, "title", "題"),
        heading(2, "first", "最初"),
        heading(3, "sub", "小見出し"),
        heading(2, "second", "次"),
        heading(4, "deep", "深い"),
      ]),
    ).toEqual([
      { slug: "first", text: "最初" },
      { slug: "second", text: "次" },
    ]);
  });

  it("h2 が無いときは空の配列を返す", () => {
    expect(blogPostToc([])).toEqual([]);
    expect(blogPostToc([heading(3, "sub", "小見出し")])).toEqual([]);
  });

  it("slug が空の h2 と、text が空白だけの h2 は項目にしない", () => {
    expect(
      blogPostToc([
        heading(2, "", "id が無い"),
        heading(2, "blank", " \u3000 "),
        heading(2, "ok", "残る"),
      ]),
    ).toEqual([{ slug: "ok", text: "残る" }]);
  });

  it("脚注の節の h2（id が footnote-label）は項目にしない", () => {
    expect(
      blogPostToc([
        heading(2, "first", "最初"),
        heading(2, "footnote-label", "Footnotes"),
      ]),
    ).toEqual([{ slug: "first", text: "最初" }]);
    expect(blogPostToc([heading(2, "footnote-label", "Footnotes")])).toEqual(
      [],
    );
  });
});
