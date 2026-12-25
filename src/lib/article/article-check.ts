import { type BlogFrontmatter, blogSchema } from "../blog/blog-schema.ts";
import { applyArticleDefaults, isEmptyValue } from "./article-defaults.ts";
import { buildArticleEvent, fitsBunkerRequest } from "./article-event.ts";
import {
  bodyOf,
  type DeadMark,
  FILE_NAME,
  htmlTokens,
  imageFileName,
  imageTargets,
  listDeadMarks,
  replaceImages,
} from "./article-syntax.ts";
import { readArticle, splitArticle } from "./article-text.ts";
import type { ImageKind } from "./image-kind.ts";
import { convertToNostrMarkdown } from "./nostr-syntax.ts";
import { isZennTarget } from "./zenn-article.ts";
import { convertToZennSyntax } from "./zenn-syntax.ts";

/** What a file in the directory of an article is: an image, another file, or a symbolic link. */
export type ArticleFileKind = ImageKind | "other" | "symlink";

/** Why an article cannot be published. */
export type ArticleProblemCode =
  | "no_frontmatter"
  | "broken_frontmatter"
  | "title"
  | "slug"
  | "date"
  | "tags"
  | "emoji"
  | "series"
  | "topics"
  | "sponsor"
  | "description"
  | "file_name"
  | "symlink"
  | "image_target"
  | "image_missing"
  | "image_kind"
  | "html"
  | "html_structure"
  | "leading_indent"
  | "zenn_syntax"
  | "zenn_title"
  | "zenn_topics"
  | "nostr_size";

/** What the author is told about an article that can be published. */
export type ArticleNoteCode = "zenn_not_tech" | "dead_link" | "dead_bold";

/** One finding: a code for programs, and a sentence for the author. */
export type ArticleFinding<Code extends string> = {
  code: Code;
  message: string;
};

export type ArticleCheckResult = {
  /** Why the article cannot be published. It can be when there are none. */
  problems: ArticleFinding<ArticleProblemCode>[];
  notes: ArticleFinding<ArticleNoteCode>[];
};

/** Input of {@link checkArticle}. */
export type ArticleCheckInput = {
  /** The name of the directory of the article. */
  slug: string;
  /** The whole text of `index.md`. */
  text: string;
  /** Every file in the directory by name. An image is told by `detectImageKind`. */
  files: ReadonlyMap<string, ArticleFileKind>;
  /**
   * What to do when `date` is empty: `"assume"` checks the rest with a date in its place, for the
   * editor, which writes the date when the article is published; `"reject"` makes it a problem.
   */
  emptyDate: "assume" | "reject";
};

/** A date in the place of an empty one. Any date has the same length in the Nostr event. */
const ASSUMED_DATE = new Date("2026-01-01T00:00:00Z");

/** Zenn's limits. It counts the length of a JavaScript string. */
const ZENN_TITLE_LENGTH = 70;
const ZENN_TOPIC_LENGTH = 18;

const FIELD_MESSAGES = {
  title:
    '題名を読めません。題名を書いてください。数や日付だけの題名は "" で囲みます。',
  slug: "記事のディレクトリの名前が、URL に使えない形です。英小文字、数字、_、- の 12〜50 字にしてください。",
  date: "公開日（date）を読めません。2026-01-31T12:00:00+09:00 のような形で書いてください。",
  tags: "種類（tags）が正しくありません。技術か日記を [技術] のように書いてください。",
  emoji:
    "絵文字（emoji）が正しくありません。絵文字を 1 つだけにするか、空にしてください。",
  series:
    'シリーズ（series）を読めません。50 字までの名前を 1 つだけ書いてください。数や日付だけの名前は "" で囲みます。',
  topics:
    "タグ（topics）が正しくありません。それぞれ 50 字までで、5 個までの文字の並びにしてください。",
  sponsor:
    "提供（sponsor）が正しくありません。name に名前を書き、url は http か https の URL にしてください。",
  description:
    "説明（description）を読めません。文字で書くか、空にしてください。",
} as const satisfies Record<keyof BlogFrontmatter, string>;

const EMPTY_MESSAGES: { [field: string]: string } = {
  title: "題名がありません。題名を書いてください。",
  date: "公開日（date）がありません。2026-01-31T12:00:00+09:00 のような形で書いてください。",
  tags: "種類がありません。技術か日記を選んでください。",
};

function isField(name: unknown): name is keyof BlogFrontmatter {
  return typeof name === "string" && Object.hasOwn(FIELD_MESSAGES, name);
}

/** Shortens a part of the article so that it fits in a message. */
function excerpt(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 60 ? `${line.slice(0, 60)}…` : line;
}

function lineAt(body: string, offset: number): number {
  return body.slice(0, offset).split("\n").length;
}

/** Checks the frontmatter with its empty fields filled in, and gives what the schema reads. */
function checkFrontmatter(
  values: Record<string, unknown>,
  filled: Record<string, unknown>,
): {
  frontmatter: BlogFrontmatter | null;
  problems: ArticleCheckResult["problems"];
} {
  const parsed = blogSchema.safeParse(filled);
  if (parsed.success) return { frontmatter: parsed.data, problems: [] };
  const names = new Set(
    parsed.error.issues.map(({ path }) => path[0]).filter(isField),
  );
  const problems: ArticleCheckResult["problems"] = [];
  for (const name of names) {
    // These two are empty only because the field that they are made from is wrong.
    const derived = name === "emoji" || name === "description";
    if (derived && isEmptyValue(values[name])) continue;
    const empty = isEmptyValue(filled[name]) ? EMPTY_MESSAGES[name] : undefined;
    problems.push({ code: name, message: empty ?? FIELD_MESSAGES[name] });
  }
  return { frontmatter: null, problems };
}

function checkFiles(
  files: ArticleCheckInput["files"],
): ArticleCheckResult["problems"] {
  const problems: ArticleCheckResult["problems"] = [];
  for (const [name, kind] of files) {
    if (!FILE_NAME.test(name)) {
      problems.push({
        code: "file_name",
        message: `ファイル「${excerpt(name)}」の名前は使えません。英数字、_、-、. だけの名前に変えてください。`,
      });
    }
    if (kind === "symlink") {
      problems.push({
        code: "symlink",
        message: `「${excerpt(name)}」はシンボリックリンクです。ファイルそのものを置いてください。`,
      });
    }
  }
  return problems;
}

function checkImages(
  body: string,
  files: ArticleCheckInput["files"],
): ArticleCheckResult["problems"] {
  const problems = new Map<string, ArticleCheckResult["problems"][number]>();
  for (const { url } of imageTargets(body)) {
    const name = imageFileName(url);
    const shown = excerpt(url);
    if (name === null) {
      problems.set(url, {
        code: "image_target",
        message: /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url)
          ? `画像「${shown}」は、ほかのサイトの URL なので使えません。記事に貼り直してください。`
          : `画像「${shown}」の書き方が正しくありません。記事と同じ場所にあるファイルの名前だけを書いてください。`,
      });
      continue;
    }
    const kind = files.get(name);
    if (kind === undefined) {
      problems.set(name, {
        code: "image_missing",
        message: `画像「${name}」が見つかりません。貼り直すか、本文から消してください。`,
      });
    } else if (kind === "other") {
      problems.set(name, {
        code: "image_kind",
        message: `「${name}」は使えない形式です。JPEG、PNG、WebP、GIF、AVIF のどれかにしてください。`,
      });
    }
  }
  return [...problems.values()];
}

/**
 * Checks that the HTML of a body is what `docs/markdown.md` has: only its tags, each box and
 * accordion closed, a `<summary>` first in each `<details>`, and `<strong>` and `<code>` only in
 * a `<summary>`.
 */
function checkHtml(body: string): ArticleCheckResult["problems"] {
  const problems: ArticleCheckResult["problems"] = [];
  const at = (offset: number) => `本文の ${lineAt(body, offset)} 行目`;
  const structure = (offset: number, message: string) => {
    problems.push({
      code: "html_structure",
      message: `${message}（${at(offset)}）`,
    });
  };
  const open: { tag: string; from: number }[] = [];
  // The `<details>` just opened, whose `<summary>` has to come next.
  let details: { from: number; to: number } | null = null;

  for (const { tag, raw, from, to, inline } of htmlTokens(body)) {
    if (details !== null) {
      const between = body.slice(details.to, from);
      if (tag !== "summary" || /[^\s>]/.test(between)) {
        structure(
          details.from,
          "<details> のすぐ下に <summary> がありません。見出しの行を <summary> で書いてください。",
        );
      }
    }
    const afterDetails = details !== null;
    details = null;

    const inSummary = open.at(-1)?.tag === "summary";
    const isFormatting = tag !== null && /^\/?(?:strong|code)$/.test(tag);
    if (tag === null || (isFormatting && !open.some(isSummary))) {
      problems.push({
        code: "html",
        message: `HTML の「${excerpt(raw)}」は使えません（${at(from)}）。消すか、Markdown で書いてください。文字として見せるときは \`\` で囲みます。`,
      });
      continue;
    }
    if (inline && !isFormatting) {
      structure(
        from,
        `「${raw}」が行の途中にあります。タグだけの行にしてください。`,
      );
    }
    if (tag.startsWith("/")) {
      if (open.at(-1)?.tag === tag.slice(1)) {
        open.pop();
      } else {
        structure(
          from,
          `「${raw}」に対応する始まりのタグがありません。始まりと終わりを揃えてください。`,
        );
        const index = open.findLastIndex((entry) => entry.tag === tag.slice(1));
        if (index >= 0) open.length = index;
      }
      continue;
    }
    if (tag === "summary" && !afterDetails) {
      structure(
        from,
        "<summary> が <details> のすぐ下にありません。<details> の次の行に 1 つだけ書いてください。",
      );
    } else if (inSummary && !isFormatting) {
      structure(
        from,
        `<summary> の中に「${raw}」があります。</summary> で閉じてから書いてください。`,
      );
    }
    open.push({ tag, from });
    if (tag === "details") details = { from, to };
  }
  if (details !== null) {
    structure(
      details.from,
      "<details> のすぐ下に <summary> がありません。見出しの行を <summary> で書いてください。",
    );
  }
  for (const { tag, from } of open) {
    structure(from, `<${tag}> が閉じていません。</${tag}> を書いてください。`);
  }
  return problems;
}

/**
 * Checks that the body does not start with indented code. Astro trims the body before it renders
 * it, so the first line would lose its indentation, and the code would come out as text and tags.
 */
function checkLeadingIndent(body: string): ArticleCheckResult["problems"] {
  const start = body.trimStart();
  const above = body.slice(0, body.length - start.length);
  if (start === "" || !/(?:^|\n)(?: {4}| {0,3}\t)[^\n]*$/.test(above))
    return [];
  return [
    {
      code: "leading_indent",
      message:
        "本文の先頭の字下げは、サイトでは消えます。コードは ``` で囲んでください。",
    },
  ];
}

function isSummary({ tag }: { tag: string }): boolean {
  return tag === "summary";
}

/** Checks what only Zenn asks for. */
function checkZenn(
  values: Record<string, unknown>,
  body: string,
): ArticleCheckResult["problems"] {
  const problems: ArticleCheckResult["problems"] = [];
  const converted = convertToZennSyntax(body);
  if (!converted.ok) {
    const lines = [...converted.message.matchAll(/(?:: |; )line (\d+): /g)].map(
      (match) => match[1],
    );
    const where = lines.length > 0 ? `本文の ${lines.join("、")} 行目` : "本文";
    problems.push({
      code: "zenn_syntax",
      message: `Zenn の書き方に変えられない所があります（${where}）。メッセージボックスとアコーディオンは、入れ子にせず、タグだけの行で書いてください。`,
    });
  }
  const { title, topics } = values;
  if (typeof title === "string" && title.length > ZENN_TITLE_LENGTH) {
    problems.push({
      code: "zenn_title",
      message: `題名が ${title.length} 字あります。Zenn に出す記事の題名は ${ZENN_TITLE_LENGTH} 字までにしてください。`,
    });
  }
  if (!Array.isArray(topics)) return problems;
  // `blogSchema` already limits every article to the 5 topics that Zenn allows.
  for (const topic of topics) {
    if (typeof topic !== "string" || topic === "") continue;
    if (topic.length > ZENN_TOPIC_LENGTH) {
      problems.push({
        code: "zenn_topics",
        message: `タグ「${excerpt(topic)}」が長すぎます。Zenn に出す記事では ${ZENN_TOPIC_LENGTH} 字までにしてください。`,
      });
    }
    if (!/^[\p{L}\p{M}\p{N}]+$/u.test(topic)) {
      problems.push({
        code: "zenn_topics",
        message: `タグ「${excerpt(topic)}」に記号か空白があります。Zenn では使えないので、文字と数字だけにしてください。`,
      });
    }
  }
  return problems;
}

/** Tells of the marks that the author did not mean to leave like this. They do not stop anything. */
function noteDeadMarks(body: string): ArticleCheckResult["notes"] {
  const marks = listDeadMarks(body);
  const linesOf = (kind: DeadMark["kind"]) => {
    const lines = marks
      .filter((mark) => mark.kind === kind)
      .map(({ from }) => lineAt(body, from));
    return [...new Set(lines)].join("、");
  };
  const links = linesOf("link");
  const bold = linesOf("bold");
  const notes: ArticleCheckResult["notes"] = [];
  if (links !== "") {
    notes.push({
      code: "dead_link",
      message: `文字か行き先の無いリンクがあります（本文の ${links} 行目）。`,
    });
  }
  if (bold !== "") {
    notes.push({
      code: "dead_bold",
      message: `太字にならない ** があります（本文の ${bold} 行目）。「」や句読点は、** の外に出してください。`,
    });
  }
  return notes;
}

/** Tells whether the event of the article, in the form it is sent in, fits in one request. */
function fitsNostr(
  slug: string,
  filled: Record<string, unknown>,
  frontmatter: BlogFrontmatter | null,
  body: string,
): boolean {
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  // The body is measured even when a field is wrong, so that every problem is found at once.
  const measured = frontmatter ?? {
    title: text(filled.title),
    slug,
    tags: [],
    emoji: "",
    description: text(filled.description),
  };
  const published = replaceImages(
    body,
    () => `https://ikili.pro/img/${"0".repeat(64)}.webp`,
  );
  return fitsBunkerRequest(
    buildArticleEvent({
      frontmatter: measured,
      body: convertToNostrMarkdown(published),
      publishedDate: (frontmatter?.date ?? ASSUMED_DATE).toISOString(),
      now: ASSUMED_DATE,
    }),
  );
}

/**
 * Checks whether an article can be published. The editor and the import run this same check, so
 * that what the editor publishes does not stop the deployment. It finds every problem and does not
 * stop at the first.
 *
 * It does not look at whether the article is published, nor at whether the articles it links to are:
 * the caller compares `listLinkedSlugs` with the published ones.
 */
export function checkArticle(input: ArticleCheckInput): ArticleCheckResult {
  const { slug, text, files, emptyDate } = input;
  const problems: ArticleCheckResult["problems"] = [];
  const notes: ArticleCheckResult["notes"] = [];
  const article = readArticle(text);
  const body = bodyOf(text).replace(/\r\n?/g, "\n");

  if (article === null) {
    problems.push(
      splitArticle(text) === null
        ? {
            code: "no_frontmatter",
            message:
              "記事の先頭に設定がありません。1 行目に --- を書き、題名などを書いて、もう一度 --- の行で閉じてください。",
          }
        : {
            code: "broken_frontmatter",
            message:
              "記事の先頭の設定（--- から --- まで）を読めません。「名前: 値」の形になっているか、同じ名前が 2 つ無いかを確かめてください。",
          },
    );
  }
  const values: Record<string, unknown> = Object.fromEntries(
    (article?.fields ?? []).map(({ name, value }) => [name, value]),
  );
  const filled = applyArticleDefaults({ ...values, slug }, body);
  if (emptyDate === "assume" && isEmptyValue(filled.date)) {
    filled.date = ASSUMED_DATE;
  }
  const checked = checkFrontmatter(values, filled);
  if (article !== null) {
    problems.push(...checked.problems);
  } else {
    problems.push(...checked.problems.filter(({ code }) => code === "slug"));
  }

  problems.push(
    ...checkFiles(files),
    ...checkImages(body, files),
    ...checkHtml(body),
    ...(article === null ? [] : checkLeadingIndent(body)),
  );

  if (values.zenn === true) {
    const tags = Array.isArray(values.tags) ? values.tags : [];
    if (isZennTarget(tags)) {
      problems.push(...checkZenn(filled, body));
    } else {
      notes.push({
        code: "zenn_not_tech",
        message:
          "種類に「技術」が無いので、Zenn には出ません。出すときは「技術」を足してください。",
      });
    }
  }

  notes.push(...noteDeadMarks(body));

  if (!fitsNostr(slug, filled, checked.frontmatter, body)) {
    problems.push({
      code: "nostr_size",
      message:
        "文章が長すぎて Nostr に送れません。日本語でおよそ 2 万字までです。記事を分けてください。",
    });
  }
  return { problems, notes };
}
