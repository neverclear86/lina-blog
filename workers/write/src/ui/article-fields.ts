import {
  applyArticleDefaults,
  isEmptyValue,
} from "../../../../src/lib/article/article-defaults";
import {
  type FieldValue,
  readArticle,
  removeField,
  setField,
  splitArticle,
} from "../../../../src/lib/article/article-text";

/** The kinds of articles, in the order of the site. */
export const KINDS = ["技術", "日記"] as const;

/** An article as the screen shows it. */
export type ArticleOnScreen = {
  /** The frontmatter with its `---` lines and the blank lines below it. Not shown as text. */
  head: string;
  /** What the editor holds. */
  body: string;
  /** The line break at the end of the text, which the editor would show as an empty line. */
  tail: string;
  /**
   * Whether the frontmatter cannot be read. The whole article is then in the editor, where the
   * author can repair it, and `head` is empty.
   */
  broken: boolean;
};

/** Splits an article for the screen. {@link joinScreen} gives back exactly the same text. */
export function splitForScreen(text: string): ArticleOnScreen {
  const parts = splitArticle(text);
  const broken = parts === null || readArticle(text) === null;
  const blank = broken ? "" : (/^\n*/.exec(parts.body)?.[0] ?? "");
  const head = broken ? "" : parts.open + parts.yaml + parts.close + blank;
  const rest = text.slice(head.length);
  const tail = rest.endsWith("\n") ? "\n" : "";
  return {
    head,
    body: rest.slice(0, rest.length - tail.length),
    tail,
    broken,
  };
}

export function joinScreen({ head, body, tail }: ArticleOnScreen): string {
  return head + body + tail;
}

/** The fields that the screen edits, as they are written. Broken values are left empty. */
export type ScreenFields = {
  title: string;
  tags: string[];
  emoji: string;
  description: string;
  series: string;
  topics: string[];
  sponsorName: string;
  sponsorUrl: string;
  zenn: boolean;
};

function asText(value: unknown): string {
  if (typeof value === "string") return value;
  // YAML reads `title: 2026` as a number.
  return typeof value === "number" || typeof value === "boolean"
    ? String(value)
    : "";
}

function asList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(asText).filter(Boolean) : [];
}

function valuesOf(head: string): Record<string, unknown> {
  const fields = readArticle(head)?.fields ?? [];
  return Object.fromEntries(fields.map(({ name, value }) => [name, value]));
}

export function readFields(head: string): ScreenFields {
  const values = valuesOf(head);
  const sponsor = (values.sponsor ?? {}) as Record<string, unknown>;
  return {
    title: asText(values.title),
    tags: asList(values.tags),
    emoji: asText(values.emoji),
    description: asText(values.description),
    series: asText(values.series),
    topics: asList(values.topics),
    sponsorName: asText(sponsor.name),
    sponsorUrl: asText(sponsor.url),
    zenn: values.zenn === true,
  };
}

/** What the site shows for the fields that are empty. */
export function defaultsOf(
  head: string,
  body: string,
): { emoji: string; description: string } {
  const { emoji: _, description: __, ...rest } = valuesOf(head);
  const filled = applyArticleDefaults(rest, body);
  return {
    emoji: asText(filled.emoji),
    description: asText(filled.description),
  };
}

/** Writes a field, or removes its lines when nothing is left in it. */
export function writeField(
  head: string,
  name: string,
  value: FieldValue,
): string {
  return isEmptyValue(value) || value === false
    ? removeField(head, name)
    : setField(head, name, value);
}

/** Writes the sponsor, whose two inputs make one field. */
export function writeSponsor(head: string, name: string, url: string): string {
  return name.trim() === "" && url.trim() === ""
    ? removeField(head, "sponsor")
    : setField(head, "sponsor", {
        name: name.trim(),
        url: url.trim() || undefined,
      });
}

/** Reads topics that are typed with spaces or commas between them, with or without a `#`. */
export function parseTopics(text: string): string[] {
  return [
    ...new Set(text.split(/(?:[\s、,]|(?<![^\s、,])[#＃])+/u).filter(Boolean)),
  ];
}
