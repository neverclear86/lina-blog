import { parseFrontmatterYaml } from "./frontmatter-yaml.ts";
import { yamlString } from "./zenn-article.ts";

/**
 * The text of an article (`articles/<slug>/index.md`), read and written as text. The YAML is never
 * written back by a YAML library: that would refold long lines and change spaces, and clash with
 * the changes of the other devices.
 */

/** The parts of an article. Joined in this order, they are the text they were split from. */
export type ArticleParts = {
  /** The first `---` line, with a BOM before it when the text has one. */
  open: string;
  /** The lines between the two `---` lines. */
  yaml: string;
  /** The second `---` line. */
  close: string;
  body: string;
};

/** One field of the frontmatter: the line `name:` with the lines that belong to it. */
export type ArticleField = {
  name: string;
  /** The blank lines above the field. */
  gap: string;
  /** The comment lines above `name:`, with the blank lines among them. */
  comments: string;
  /** The line `name:` and the lines of its value. */
  lines: string;
  /** The value as YAML reads it; `null` when nothing is written after `name:`. */
  value: unknown;
};

/** An article whose frontmatter can be read and split into fields. */
export type Article = ArticleParts & {
  fields: ArticleField[];
  /** The blank and comment lines below the last field. */
  tail: string;
};

/** A value that {@link setField} writes. A property that is `undefined` is left out. */
export type FieldValue =
  | string
  | number
  | boolean
  | Date
  | null
  | readonly string[]
  | { readonly [key: string]: string | undefined };

const BOM = "\ufeff";

const PARTS =
  /^(\ufeff?---[ \t]*\r?\n)((?:(?!---[ \t]*\r?(?:\n|$))[^\n]*\n)*)(---[ \t]*\r?(?:\n|$))/;

/** The line that starts a field. YAML decides whether it really is one. */
const FIELD_LINE = /^([^\s:#"'[\]{},&*!|>%@`?-][^\s:]*):(?=\s|$)/;

/**
 * A line that continues the field above it: an indented line, an item of a list that is not
 * indented, or the bracket that closes a flow value.
 */
const CONTINUATION = /^(?:[ \t]|-(?:\s|$)|[\]}])/;

const PUBLISHED_LINE = /^published:[^\r\n]*/gm;
const PUBLISHED_TRUE_LINE =
  /^published:[ \t]*(?:true|True|TRUE)[ \t]*(?:#.*)?\r?$/m;

/** How many lines at the top of an article {@link hasLostPublished} looks at. */
const HEAD_LINES = 40;

/**
 * A line that was meant as `published: true`, however it is written: indented, after the `---` or
 * inside a `{…}`, with quotes, with spaces before the colon, or with a full-width colon.
 */
const PUBLISHED_TRUE_LOOSE =
  /^(?:.*[{,])?[\s-]*["']?published["']?\s*[:：]\s*["']?(?:true|True|TRUE)["']?\s*(?:$|[,}#])/;

/** The line that opens or closes a fenced code block. */
const FENCE = /^\s*(`{3,}(?!.*`)|~{3,})(.*)$/;

/** Characters that are always written as escapes in a double-quoted scalar. */
const NEEDS_ESCAPE = /[\p{Cc}\p{Zl}\p{Zp}\ufeff]/u;

/** Splits text into lines that keep their line end. */
function splitLines(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

/**
 * Splits an article into its frontmatter and its body. The frontmatter runs from a `---` on the
 * first line to the next `---` line; whether its YAML can be read is not checked.
 *
 * @returns The parts, or `null` when the text has no frontmatter.
 */
export function splitArticle(text: string): ArticleParts | null {
  const match = PARTS.exec(text);
  if (match === null) return null;
  const [whole, open, yaml, close] = match;
  return { open, yaml, close, body: text.slice(whole.length) };
}

/**
 * Reads an article whose frontmatter is sound.
 *
 * @returns The article, or `null` when its frontmatter is broken: there is none, its YAML cannot
 *   be read or is not a mapping, two fields have the same name, or its lines cannot be told apart
 *   into fields. An empty frontmatter is sound and has no fields.
 */
export function readArticle(text: string): Article | null {
  const parts = splitArticle(text);
  if (parts === null) return null;

  let values: unknown;
  try {
    values = parseFrontmatterYaml(parts.yaml) ?? {};
  } catch {
    return null;
  }
  if (
    typeof values !== "object" ||
    values === null ||
    Object.getPrototypeOf(values) !== Object.prototype
  ) {
    return null;
  }
  const entries = new Map<string, unknown>(Object.entries(values));

  const fields: ArticleField[] = [];
  const names = new Set<string>();
  // The blank and comment lines whose field is not known yet.
  let pending = "";
  for (const line of splitLines(parts.yaml)) {
    if (line.trim() === "" || line.startsWith("#")) {
      pending += line;
      continue;
    }
    const name = FIELD_LINE.exec(line)?.[1];
    if (name !== undefined) {
      if (names.has(name) || !entries.has(name)) return null;
      names.add(name);
      const gap = /^(?:[ \t\r]*\n)*/.exec(pending)?.[0] ?? "";
      const comments = pending.slice(gap.length);
      fields.push({
        name,
        gap,
        comments,
        lines: line,
        value: entries.get(name),
      });
      pending = "";
      continue;
    }
    const field = fields.at(-1);
    if (field === undefined || !CONTINUATION.test(line)) return null;
    field.lines += pending + line;
    pending = "";
  }
  if (names.size !== entries.size) return null;
  return { ...parts, fields, tail: pending };
}

/** Puts the fields of an article back together. The reverse of {@link readArticle}. */
export function joinArticle(article: Article): string {
  const { open, fields, tail, close, body } = article;
  const yaml = fields.map((field) => field.gap + field.comments + field.lines);
  return open + yaml.join("") + tail + close + body;
}

/**
 * Reads the value of a field.
 *
 * @returns The value as YAML reads it, `null` when nothing is written after the name, or
 *   `undefined` when the article has no such field or its frontmatter is broken.
 */
export function getField(text: string, name: string): unknown {
  return readArticle(text)?.fields.find((field) => field.name === name)?.value;
}

/** Tells whether YAML reads `key: <written>` as `value`. */
function readsBack(written: string, value: string | string[]): boolean {
  try {
    const read = parseFrontmatterYaml(`key: ${written}\n`);
    return JSON.stringify(read) === JSON.stringify({ key: value });
  } catch {
    return false;
  }
}

/** Writes a string as it is when YAML reads it back as the same string, or else in quotes. */
function formatString(value: string): string {
  return !NEEDS_ESCAPE.test(value) && readsBack(value, value)
    ? value
    : yamlString(value);
}

/** Writes what comes after `name:`, with the space or the line break before it. */
function formatValue(value: FieldValue, eol: string): string {
  if (value === null) return "";
  if (typeof value === "string") return ` ${formatString(value)}`;
  if (value instanceof Date) {
    return ` ${value.toISOString().replace(".000Z", "Z")}`;
  }
  if (typeof value !== "object") return ` ${value}`;
  if (Array.isArray(value)) {
    const items = value.map((item: string) =>
      !NEEDS_ESCAPE.test(item) && readsBack(`[${item}]`, [item])
        ? item
        : yamlString(item),
    );
    return ` [${items.join(", ")}]`;
  }
  const lines = Object.entries(value).flatMap(([key, item]) =>
    item === undefined ? [] : [`${eol}  ${key}: ${formatString(item)}`],
  );
  return lines.length === 0 ? " {}" : lines.join("");
}

/**
 * Writes the value of one field. Only the lines of that field change; a field that the article
 * does not have is added below the last one.
 *
 * @param name The name of the field, a plain word such as `title`.
 * @returns The new text. It is `text` itself when the field already has the value, or when the
 *   frontmatter is broken.
 */
export function setField(
  text: string,
  name: string,
  value: FieldValue,
): string {
  const article = readArticle(text);
  if (article === null) return text;
  const found = article.fields.find((field) => field.name === name);
  if (
    found !== undefined &&
    JSON.stringify(found.value) === JSON.stringify(value) &&
    found.value instanceof Date === value instanceof Date
  ) {
    return text;
  }
  const eol = (found?.lines ?? article.open).endsWith("\r\n") ? "\r\n" : "\n";
  const lines = `${name}:${formatValue(value, eol)}${eol}`;
  const fields =
    found === undefined
      ? [...article.fields, { name, gap: "", comments: "", lines, value }]
      : article.fields.map((field) =>
          field === found ? { ...field, lines } : field,
        );
  return joinArticle({ ...article, fields });
}

/**
 * Removes a field with the comment lines right above it. A comment that a blank line separates
 * from the field stays.
 *
 * @returns The new text, or `text` itself when it has no such field or its frontmatter is broken.
 */
export function removeField(text: string, name: string): string {
  const article = readArticle(text);
  const index = article?.fields.findIndex((field) => field.name === name) ?? -1;
  if (article === null || index < 0) return text;
  const { gap, comments } = article.fields[index];
  const kept = /^(?:[^\n]*\n)*[ \t\r]*\n/.exec(comments)?.[0] ?? "";
  const above = gap + kept;
  const fields = article.fields.filter((_, i) => i !== index);
  if (index < fields.length) {
    fields[index] = { ...fields[index], gap: above + fields[index].gap };
    return joinArticle({ ...article, fields });
  }
  return joinArticle({ ...article, fields, tail: above + article.tail });
}

/**
 * The part of a broken article that may hold its `published:` line: from the first line, a `---`,
 * to the next `---` line. When the second `---` is missing, it ends at the first blank line, so
 * that losing that line does not take a published article off the site.
 */
function brokenFrontmatter(text: string): string {
  const parts = splitArticle(text);
  if (parts !== null) return parts.open + parts.yaml;
  if (!/^\ufeff?---[ \t]*\r?\n/.test(text)) return "";
  const blank = /\n[ \t]*\r?\n/.exec(text);
  return blank === null ? text : text.slice(0, blank.index + 1);
}

/**
 * Tells whether an article is published: whether `published` is `true`. A broken article is
 * published when its frontmatter has a line `published: true`, so that a typing error does not
 * take it off the site without a word. The body is never looked at.
 */
export function isPublished(text: string): boolean {
  if (readArticle(text) !== null) return getField(text, "published") === true;
  return PUBLISHED_TRUE_LINE.test(brokenFrontmatter(text));
}

/**
 * Tells whether an article was probably meant to be published although {@link isPublished} says it
 * is not, because the `---` lines or the `published` line are broken. Then its top has a line that
 * looks like `published: true`, outside a code block. The import stops at such an article instead
 * of taking it off the site without a word; the editor and the merge go by `isPublished` alone.
 */
export function hasLostPublished(text: string): boolean {
  if (readArticle(text) !== null || isPublished(text)) return false;
  let fence: string | null = null;
  for (const line of text.split(/\r\n?|\n/, HEAD_LINES)) {
    const [, marks, rest] = FENCE.exec(line) ?? [];
    if (fence !== null) {
      if (marks?.startsWith(fence) && rest.trim() === "") fence = null;
    } else if (marks !== undefined) {
      fence = marks;
    } else if (PUBLISHED_TRUE_LOOSE.test(line)) {
      return true;
    }
  }
  return false;
}

/**
 * Writes `published`. In a broken article, every `published:` line of the frontmatter is
 * rewritten, and nothing is added when there is none.
 */
export function setPublished(text: string, published: boolean): string {
  if (readArticle(text) !== null) return setField(text, "published", published);
  const head = brokenFrontmatter(text);
  return (
    head.replace(PUBLISHED_LINE, `published: ${published}`) +
    text.slice(head.length)
  );
}

/**
 * Removes `published`, which makes the article a draft. In a broken article, every `published:`
 * line of the frontmatter is removed.
 */
export function removePublished(text: string): string {
  if (readArticle(text) !== null) return removeField(text, "published");
  const head = brokenFrontmatter(text);
  return (
    head.replace(/^published:[^\n]*(?:\n|$)/gm, "") + text.slice(head.length)
  );
}

/**
 * Puts an article in the form that texts are compared and stored in: LF line ends, exactly one
 * line break at the end, and no BOM at the start.
 */
export function normalizeArticleText(text: string): string {
  const lf = (text.startsWith(BOM) ? text.slice(1) : text).replace(
    /\r\n?/g,
    "\n",
  );
  let end = lf.length;
  while (end > 0 && lf[end - 1] === "\n") end--;
  return `${lf.slice(0, end)}\n`;
}
