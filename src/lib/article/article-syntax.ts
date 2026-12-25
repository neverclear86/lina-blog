import type { SyntaxNode, Tree } from "@lezer/common";
import {
  type BlockContext,
  GFM,
  type Line,
  type MarkdownConfig,
  parser,
} from "@lezer/markdown";
import { splitArticle } from "./article-text.ts";

/**
 * What the body of an article contains, read from the syntax tree of its Markdown and not by
 * matching the text: a pattern takes the code around a tag for text, and the other way round.
 */

/** Rule for the name of a file in the directory of an article. */
export const FILE_NAME = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

const FOOTNOTE_START = /^\[\^[^\]\s]+\]:[ \t]*/;

/**
 * A footnote definition, which this site renders and `GFM` of `@lezer/markdown` does not know. It
 * would take `[^1]: ![a](b.webp)` for a link reference, and an indented second paragraph for code.
 */
const footnotes: MarkdownConfig = {
  defineNodes: [
    {
      name: "FootnoteDefinition",
      block: true,
      composite(_cx, line) {
        if (line.pos === line.text.length) return true;
        if (line.indent < line.baseIndent + 4) return false;
        line.moveBaseColumn(line.baseIndent + 4);
        return true;
      },
    },
  ],
  parseBlock: [
    {
      name: "FootnoteDefinition",
      before: "LinkReference",
      parse(cx, line) {
        const start = footnoteStart(line);
        if (start === 0) return false;
        cx.startComposite("FootnoteDefinition", line.pos);
        line.moveBase(line.pos + start);
        return null;
      },
      endLeaf: (_cx, line) => footnoteStart(line) > 0,
    },
  ],
};

/** Length of the `[^name]:` that the line starts with, or 0. */
function footnoteStart(line: Line): number {
  if (line.indent >= line.baseIndent + 4) return 0;
  return FOOTNOTE_START.exec(line.text.slice(line.pos))?.[0].length ?? 0;
}

const BLOCK_TAG =
  /^(?:<\/?(?:aside|details|summary)(?=[\s/>]|$)|<\/?(?:strong|code)>\s*$)/i;

/**
 * An HTML block in a quote. The parser of `@lezer/markdown` looks for the blank line that ends the
 * block in the whole line, `>` included, so it would read the rest of the quote as HTML.
 */
const quotedHtml: MarkdownConfig = {
  parseBlock: [
    {
      name: "QuotedHTMLBlock",
      before: "HTMLBlock",
      parse(cx: BlockContext, line: Line) {
        if (
          cx.depth < 2 ||
          line.indent >= line.baseIndent + 4 ||
          !BLOCK_TAG.test(line.text.slice(line.pos))
        ) {
          return false;
        }
        const from = cx.lineStart + line.pos;
        const depth = cx.depth;
        const marks = [];
        // `depth` of the line is not in the type: how many of the parent blocks go on in it.
        while (
          cx.nextLine() &&
          !((line as Line & { depth: number }).depth < depth) &&
          line.pos < line.text.length
        ) {
          marks.push(...line.markers);
        }
        cx.addElement(cx.elt("HTMLBlock", from, cx.prevLineEnd(), marks));
        return true;
      },
    },
  ],
};

const articleParser = parser.configure([GFM, footnotes, quotedHtml]);

/**
 * Parses the body of an article: GFM with footnotes. The offsets in the tree are those of `body`.
 *
 * `@lezer/markdown` takes an indented line right below a link reference for code, while it goes on
 * the paragraph that the reference started. Such an indentation is parsed as text of the same
 * length instead.
 */
export function parseBody(body: string): Tree {
  let source = body;
  for (;;) {
    const tree = articleParser.parse(source);
    const from = misreadCode(source, tree);
    if (from < 0) return tree;
    const lineStart = source.lastIndexOf("\n", from - 1) + 1;
    const indent = /[ \t]*$/.exec(source.slice(lineStart, from))?.[0] ?? "";
    source =
      source.slice(0, from - indent.length) +
      "\u200b".repeat(indent.length) +
      source.slice(from);
  }
}

/** Offset of a code block that starts on the line below a link reference, or -1. */
function misreadCode(source: string, tree: Tree): number {
  let found = -1;
  tree.iterate({
    enter({ name, from, node }) {
      if (found >= 0) return false;
      if (name !== "CodeBlock") return true;
      // The reference can be the last thing in a quote or a list above.
      let above = node.prevSibling;
      while (above?.name === "QuoteMark") above = above.prevSibling;
      while (above?.lastChild && above.name !== "LinkReference") {
        above = above.lastChild;
      }
      if (
        above?.name === "LinkReference" &&
        source.slice(above.to, from).split("\n").length === 2
      ) {
        found = from;
      }
      return false;
    },
  });
  return found;
}

/** The body of an article, or the whole text when it has no frontmatter. */
export function bodyOf(text: string): string {
  return splitArticle(text)?.body ?? text;
}

const HTML_NODES = new Set([
  "HTMLBlock",
  "HTMLTag",
  "Comment",
  "CommentBlock",
  "ProcessingInstruction",
  "ProcessingInstructionBlock",
]);

/** The tags that `docs/markdown.md` has, written exactly like this. */
const ALLOWED_TAG =
  /<aside class="(?:note|warning)">|<details(?: open)?>|<\/?summary>|<\/?strong>|<\/?code>|<\/(?:aside|details)>/y;

/**
 * Finds the first tag, comment or declaration in a piece of HTML that an article must not use.
 *
 * @param html HTML that a Markdown parser has told apart from the text and the code around it.
 * @returns The tag as it is written, or `null` when all of them are those of `docs/markdown.md`.
 */
export function findForbiddenHtml(html: string): string | null {
  const start = /<(?:\/?[A-Za-z]|[!?])/g;
  for (;;) {
    const from = start.exec(html)?.index;
    if (from === undefined) return null;
    ALLOWED_TAG.lastIndex = from;
    const allowed = ALLOWED_TAG.exec(html)?.[0];
    if (allowed === undefined) {
      return /^[^>\n]*>?/.exec(html.slice(from))?.[0] ?? "";
    }
    start.lastIndex = from + allowed.length;
  }
}

/** A tag, comment, declaration or processing instruction in the HTML of an article. */
export type HtmlToken = {
  /** Offset in the body. */
  from: number;
  to: number;
  raw: string;
  /** Whether it is inside a paragraph, and not in a block of HTML. */
  inline: boolean;
  /** The name with `/` before it for a closing tag, or `null` for HTML that must not be used. */
  tag: string | null;
};

/**
 * Lists the HTML of a body in order. HTML in code is not listed. A block of HTML can hold several
 * tags with text between them, so its text is cut into tags here.
 */
export function htmlTokens(body: string): HtmlToken[] {
  const tokens: HtmlToken[] = [];
  parseBody(body).iterate({
    enter(node) {
      if (!HTML_NODES.has(node.name)) return true;
      const inline = node.name === "HTMLTag" || node.name === "Comment";
      const start = /<(?:\/?[A-Za-z]|[!?])/g;
      start.lastIndex = node.from;
      for (;;) {
        const match = start.exec(body);
        if (match === null || match.index >= node.to) return false;
        const from = match.index;
        ALLOWED_TAG.lastIndex = from;
        const allowed = ALLOWED_TAG.exec(body)?.[0];
        const raw =
          allowed ?? /^[^>\n]*>?/.exec(body.slice(from, node.to))?.[0] ?? "";
        const tag = allowed && (/\/?[a-z]+/.exec(allowed)?.[0] ?? null);
        const to = from + raw.length;
        tokens.push({ from, to, raw, inline, tag: tag ?? null });
        start.lastIndex = to;
      }
    },
  });
  return tokens;
}

/** The text of a link target without its `<>` and its backslash escapes. */
function unescapeTarget(raw: string): string {
  return raw
    .replace(/^<([\s\S]*)>$/, "$1")
    .replace(/\\([!-/:-@[-`{-~])/g, "$1");
}

/** The form in which two labels of a link reference are compared. */
function normalizeLabel(label: string): string {
  return label.trim().replace(/\s+/g, " ").toLowerCase().toUpperCase();
}

/** A link target as it is written, with its offsets in the body. */
type Target = { url: string; from: number; to: number };

function target(body: string, from: number, to: number): Target {
  return { url: unescapeTarget(body.slice(from, to)), from, to };
}

/** The targets of the link references of a body by label. The first of two is used. */
export function linkDefinitions(
  body: string,
  tree: Tree = parseBody(body),
): Map<string, Target> {
  const definitions = new Map<string, Target>();
  tree.iterate({
    enter(node) {
      if (node.name !== "LinkReference") return true;
      const label = node.node.getChild("LinkLabel");
      const url = node.node.getChild("URL");
      if (label && url) {
        const key = normalizeLabel(body.slice(label.from + 1, label.to - 1));
        if (!definitions.has(key)) {
          definitions.set(key, target(body, url.from, url.to));
        }
      }
      return false;
    },
  });
  return definitions;
}

/**
 * Finds the target of a `Link` or `Image` node.
 *
 * @returns The target, or `null` when the node is a reference to a label that is not defined, which
 *   the site shows as the text it is.
 */
export function linkTarget(
  body: string,
  node: SyntaxNode,
  definitions: Map<string, Target>,
): Target | null {
  const marks = node.getChildren("LinkMark");
  const paren = marks.find((mark) => body[mark.from] === "(");
  if (paren !== undefined) {
    const url = node.getChildren("URL").find((child) => child.from >= paren.to);
    return url
      ? target(body, url.from, url.to)
      : { url: "", from: paren.to, to: paren.to };
  }
  const written = node.getChild("LinkLabel");
  const label =
    written !== null && written.to - written.from > 2
      ? body.slice(written.from + 1, written.to - 1)
      : body.slice(marks[0]?.to, marks[1]?.from);
  return definitions.get(normalizeLabel(label)) ?? null;
}

/**
 * Lists where a body names its images: the target of each `![…](…)`, and for `![…][label]` the
 * target in the definition of the label, once for each place.
 */
export function imageTargets(body: string): Target[] {
  const tree = parseBody(body);
  const definitions = linkDefinitions(body, tree);
  const targets = new Map<number, Target>();
  tree.iterate({
    enter(node) {
      if (node.name !== "Image") return true;
      const found = linkTarget(body, node.node, definitions);
      if (found !== null) targets.set(found.from, found);
      // The images in the text of an image are not shown.
      return found === null;
    },
  });
  return [...targets.values()].sort((a, b) => a.from - b.from);
}

/**
 * The name of the file in the directory of the article that an image target means, with `%20` and
 * the like decoded, or `null` when the target is not a file name.
 */
export function imageFileName(url: string): string | null {
  try {
    const name = decodeURIComponent(url);
    return FILE_NAME.test(name) ? name : null;
  } catch {
    return null;
  }
}

/**
 * Lists the names of the image files that an article uses, each once, in order. It does not look
 * whether the files exist.
 *
 * @param text The whole text of the article; its frontmatter may be broken.
 */
export function listImageNames(text: string): string[] {
  const names = imageTargets(bodyOf(text)).map(({ url }) => imageFileName(url));
  return [...new Set(names.filter((name) => name !== null))];
}

/**
 * Replaces the image files that a body names with URLs.
 *
 * @param toUrl Gives the URL of a file. The URL is written as it is, so it must not have spaces or
 *   parentheses.
 */
export function replaceImages(
  body: string,
  toUrl: (name: string) => string,
): string {
  let result = "";
  let end = 0;
  for (const { url, from, to } of imageTargets(body)) {
    const name = imageFileName(url);
    if (name === null) continue;
    result += body.slice(end, from) + toUrl(name);
    end = to;
  }
  return result + body.slice(end);
}

/** A mark that a reader would see as it is, or a link that leads nowhere. */
export type DeadMark = { kind: "link" | "bold"; from: number };

const NOT_TEXT = new Set([
  ...HTML_NODES,
  "FencedCode",
  "CodeBlock",
  "InlineCode",
  "EmphasisMark",
  "Escape",
  "URL",
  "LinkLabel",
  "LinkReference",
  "HorizontalRule",
]);

/**
 * Lists the links without words or without a target, and the `**` that make nothing bold, such as
 * those of `**「猫」**が`: CommonMark takes no mark that stands between a bracket and a letter.
 */
export function listDeadMarks(body: string): DeadMark[] {
  const tree = parseBody(body);
  const definitions = linkDefinitions(body, tree);
  const found: DeadMark[] = [];
  const skipped: { from: number; to: number }[] = [];
  tree.iterate({
    enter(node) {
      const { name, from, to } = node;
      if (name === "Link") {
        const url = linkTarget(body, node.node, definitions)?.url;
        const isEmpty = /^\[\s*\]/.test(body.slice(from, to));
        if (url !== undefined && (isEmpty || /^(?:https?:\/\/)?$/.test(url))) {
          found.push({ kind: "link", from });
        }
      }
      if (!NOT_TEXT.has(name)) return true;
      skipped.push({ from, to });
      return false;
    },
  });
  for (const { index } of body.matchAll(/\*\*/g)) {
    if (!skipped.some(({ from, to }) => index < to && index + 2 > from)) {
      found.push({ kind: "bold", from: index });
    }
  }
  return found.sort((a, b) => a.from - b.from);
}

const ARTICLE_URL = /^https?:\/\/ikili\.pro\/blog\/([^/?#\s]+)\/?(?:[?#].*)?$/i;

/**
 * Lists the slugs of the articles of this site that an article links to, each once, in order. The
 * caller checks whether they are published.
 *
 * @param text The whole text of the article; its frontmatter may be broken.
 */
export function listLinkedSlugs(text: string): string[] {
  const body = bodyOf(text);
  const slugs = new Set<string>();
  parseBody(body).iterate({
    enter(node) {
      if (node.name !== "URL") return;
      const { url } = target(body, node.from, node.to);
      const slug = ARTICLE_URL.exec(url)?.[1];
      if (slug !== undefined) slugs.add(slug);
    },
  });
  return [...slugs];
}
