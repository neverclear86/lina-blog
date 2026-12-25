import type { SyntaxNode } from "@lezer/common";
import { linkDefinitions, linkTarget, parseBody } from "./article-syntax.ts";

const DEFAULT_EMOJI = new Map<unknown, string>([
  ["技術", "💻"],
  ["日記", "📔"],
]);

const DESCRIPTION_LENGTH = 120;

/** Nodes in a paragraph that are marks or are not text to read. */
const NOT_TEXT = new Set([
  "CodeMark",
  "Comment",
  "EmphasisMark",
  "HTMLTag",
  "Image",
  "LinkMark",
  "ProcessingInstruction",
  "QuoteMark",
  "StrikethroughMark",
]);

const NAMED_REFERENCES: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: '"',
};

/** The character that a reference such as `&amp;` or `&#x3042;` stands for. */
function decodeReference(reference: string): string {
  const name = reference.slice(1, -1);
  if (!name.startsWith("#")) return NAMED_REFERENCES[name] ?? reference;
  const code = /^#x/i.test(name)
    ? Number.parseInt(name.slice(2), 16)
    : Number.parseInt(name.slice(1), 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : reference;
}

/** The text of a node as a reader sees it, without the marks of Markdown. */
function readableText(
  body: string,
  node: SyntaxNode,
  definitions: ReturnType<typeof linkDefinitions>,
): string {
  if (NOT_TEXT.has(node.name)) {
    // `![a]` without a definition is text.
    return node.name === "Image" && !linkTarget(body, node, definitions)
      ? body.slice(node.from, node.to)
      : "";
  }
  const source = body.slice(node.from, node.to);
  if (node.name === "Escape") return source.slice(1);
  if (node.name === "Entity") return decodeReference(source);
  if (node.name === "HardBreak") return "\n";
  if (node.name === "Link" && !linkTarget(body, node, definitions)) {
    return source.startsWith("[^") ? "" : source;
  }

  // Only what is between the brackets of a link is shown, not its target.
  const [open, close] =
    node.name === "Link" ? node.getChildren("LinkMark") : [];
  const to = close?.from ?? node.to;
  let text = "";
  let end = open?.to ?? node.from;
  for (let child = node.childAfter(end); child; child = child.nextSibling) {
    if (child.from >= to) break;
    text += body.slice(end, child.from);
    text += readableText(body, child, definitions);
    end = child.to;
  }
  return text + body.slice(end, to);
}

/**
 * The text of the first paragraph of a body, on one line and without the marks of Markdown.
 * Paragraphs in lists and quotes are not looked at, and paragraphs of only images or only a URL
 * (a video) are passed over.
 *
 * @returns The text, or an empty string when there is no such paragraph.
 */
function firstParagraph(body: string): string {
  const tree = parseBody(body);
  const definitions = linkDefinitions(body, tree);
  for (const paragraph of tree.topNode.getChildren("Paragraph")) {
    const text = readableText(body, paragraph, definitions)
      // A line break between Japanese letters is not a space.
      .replace(/(?<=[^\p{ASCII}\s])\s*\n\s*(?=[^\p{ASCII}\s])/gu, "")
      .replace(/\s+/g, " ")
      .trim();
    if (text !== "" && !/^https?:\/\/\S+$/.test(text)) return text;
  }
  return "";
}

/** Cuts text to a number of characters, counted as a reader does. */
function cutText(text: string, length: number): string {
  let result = "";
  let count = 0;
  const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
  for (const { segment } of segmenter.segment(text)) {
    if (count === length) break;
    result += segment;
    count++;
  }
  return result.trimEnd();
}

/** Tells whether a field counts as empty: it is missing, or nothing is written in it. */
export function isEmptyValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "") ||
    (Array.isArray(value) && value.length === 0)
  );
}

/**
 * Fills in the fields that an article may leave empty. The article itself is not changed.
 *
 * - `emoji` is that of the first tag, and stays empty when the tag is not known.
 * - `description` is the first paragraph of the body, cut to 120 characters, or the title when
 *   there is none.
 * - Empty `series`, `topics` and `sponsor` are left out.
 *
 * @param values The fields of the frontmatter by name, as YAML reads them.
 * @param body The Markdown after the frontmatter.
 * @returns The fields, with the other ones as they are. They are not checked.
 */
export function applyArticleDefaults(
  values: Readonly<Record<string, unknown>>,
  body: string,
): Record<string, unknown> {
  const { emoji, description, series, topics, sponsor, ...rest } = values;
  const { tags, title } = values;
  const filled: Record<string, unknown> = { ...rest };
  filled.emoji = isEmptyValue(emoji)
    ? DEFAULT_EMOJI.get(Array.isArray(tags) ? tags[0] : undefined)
    : emoji;
  filled.description = isEmptyValue(description)
    ? cutText(firstParagraph(body), DESCRIPTION_LENGTH) || title
    : description;
  if (!isEmptyValue(series)) filled.series = series;
  if (!isEmptyValue(topics)) filled.topics = topics;
  if (!isEmptyValue(sponsor)) filled.sponsor = sponsor;
  return filled;
}
