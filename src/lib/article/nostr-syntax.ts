import { htmlTokens } from "./article-syntax.ts";

/** A box or an accordion that the current line is in. */
type Container = {
  tag: string;
  /** What precedes the opening tag on its line: quote marks, a list marker, indentation. */
  prefix: string;
  /** Whether a line of it has been written, so that its list marker is used up. */
  started: boolean;
};

/** Everything of a line before its content: quote marks, list markers and indentation. */
const LINE_PREFIX = /^(?:[ \t>]|(?:[-*+]|\d{1,9}[.)])[ \t])*$/;

const CHARACTER_REFERENCES: Record<string, string> = {
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&amp;": "&",
};

/** Writes `text` as a code span, with a fence that is longer than the backticks in it. */
function codeSpan(text: string): string {
  const longest = Math.max(
    0,
    ...(text.match(/`+/g) ?? []).map((run) => run.length),
  );
  const fence = "`".repeat(longest + 1);
  const space = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return `${fence}${space}${text}${space}${fence}`;
}

/**
 * The HTML in a `<summary>` as one line of bold Markdown. `<strong>` is dropped because all of it
 * is bold, and the characters that Markdown would read as marks are escaped.
 */
function boldTitle(html: string): string {
  const title = html
    .replace(/\s*\n[ \t>]*/g, " ")
    .replace(/<\/?strong>/g, "")
    .split(/<code>([\s\S]*?)<\/code>/)
    .map((part, index) =>
      index % 2 === 0
        ? part.replace(/[\\`*_[\]~]/g, "\\$&")
        : codeSpan(
            part.replace(
              /&(?:lt|gt|quot|amp|#39);/g,
              (reference) => CHARACTER_REFERENCES[reference],
            ),
          ),
    )
    .join("")
    .trim();
  return title === "" ? "" : `**${title}**`;
}

/** The blank form of a prefix: its quote marks, with spaces for its list markers. */
function continuation(prefix: string): string {
  return prefix.replace(/[^>\t]/g, " ");
}

function hasListMarker(prefix: string): boolean {
  return /[^\s>]/.test(prefix);
}

/** Writes the lines of the converted body, each in the quotes that it is in. */
class Writer {
  readonly #lines: string[] = [];
  readonly #containers: Container[] = [];
  #lastIsBlank = true;
  /** Whether the blank lines of the body are left out until the next content. */
  #skipsBlank = false;

  /** Writes a line of the body, or a title that takes the place of one. */
  line(text: string): void {
    const blank = /^[ \t>]*$/.test(text);
    if (blank && this.#skipsBlank) return;
    this.#write(text);
    this.#lastIsBlank = blank;
    this.#skipsBlank &&= blank;
  }

  /** Makes sure that a blank line follows. `prefix` is that of the block it is next to. */
  separate(prefix: string): void {
    if (!this.#lastIsBlank) this.#write(continuation(prefix));
    this.#lastIsBlank = true;
    this.#skipsBlank = true;
  }

  open(tag: string, prefix: string): void {
    // A blank line above a list item would make the list loose.
    if (!hasListMarker(prefix)) this.separate(prefix);
    this.#containers.push({ tag, prefix, started: false });
    this.#lastIsBlank = true;
    this.#skipsBlank = true;
  }

  close(tag: string): void {
    const index = this.#containers.findLastIndex((entry) => entry.tag === tag);
    if (index < 0) return;
    this.#dropBlankEnd();
    const [{ prefix }] = this.#containers.splice(index);
    this.#lastIsBlank = this.#lines.length === 0;
    this.separate(prefix);
  }

  finish(): string {
    this.#dropBlankEnd();
    return this.#lines.join("\n");
  }

  #dropBlankEnd(): void {
    while (/^[ \t>]*$/.test(this.#lines.at(-1) ?? "x")) this.#lines.pop();
  }

  #write(source: string): void {
    let text = source;
    for (const container of this.#containers.toReversed()) {
      const { tag, prefix } = container;
      // The list marker before the opening tag moves to the first line inside.
      const takesMarker = !container.started && hasListMarker(prefix);
      container.started = true;
      if (takesMarker) text = prefix + text.slice(prefix.length);
      if (tag !== "aside") continue;
      const content = text.search(/[^ \t>]/);
      const column =
        takesMarker || content < 0
          ? prefix.length
          : Math.min(content, prefix.length);
      text = `${text.slice(0, column).padEnd(column)}> ${text.slice(column)}`;
    }
    this.#lines.push(/^[ \t>]*$/.test(text) ? text.trimEnd() : text);
  }
}

/**
 * Converts the body of an article to Markdown without HTML, which NIP-23 forbids:
 *
 * - `<aside>` becomes a quote. A quote has no kind, so note and warning look the same.
 * - `<details>` becomes its `<summary>` in bold and what is inside, which is always open.
 *
 * Code is not changed, and neither is any other HTML: `checkArticle` rejects it. A closing tag
 * without its opening tag is removed, and a box that is not closed runs to the end.
 *
 * @param body The Markdown after the frontmatter, with LF line ends.
 * @returns The converted body, or `body` itself when it has no HTML to convert.
 */
export function convertToNostrMarkdown(body: string): string {
  const tokens = htmlTokens(body).filter(({ tag }) =>
    /^\/?(?:aside|details|summary)$/.test(tag ?? ""),
  );
  if (tokens.length === 0) return body;

  const writer = new Writer();
  // What precedes the tag that was read last on its line.
  let prefix = "";
  let end = 0;
  /** Writes the text between two tags, which can start and end in the middle of a line. */
  const writeText = (text: string) => {
    const lines = text.split("\n");
    if (end > 0) {
      // The rest of the line of a tag.
      const rest = lines.shift() ?? "";
      prefix = continuation(prefix);
      if (rest.trim() !== "") writer.line(prefix + rest.trimStart());
      if (lines.length === 0) return;
    }
    const last = lines.pop() ?? "";
    for (const line of lines) writer.line(line);
    if (LINE_PREFIX.test(last)) {
      prefix = last;
    } else {
      writer.line(last);
      prefix = /^[ \t>]*/.exec(last)?.[0] ?? "";
    }
  };

  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    const { tag } = token;
    writeText(body.slice(end, token.from));
    end = token.to;
    if (tag === "aside" || tag === "details") {
      writer.open(tag, prefix);
    } else if (tag === "/aside" || tag === "/details") {
      writer.close(tag.slice(1));
    } else if (tag === "summary" && tokens[index + 1]?.tag === "/summary") {
      index++;
      const title = boldTitle(body.slice(token.to, tokens[index].from));
      end = tokens[index].to;
      writer.separate(prefix);
      if (title !== "") writer.line(continuation(prefix) + title);
      writer.separate(prefix);
    }
  }
  writeText(body.slice(end));
  const text = writer.finish();
  return body.endsWith("\n") && text !== "" ? `${text}\n` : text;
}
