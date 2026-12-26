import { redo, undo } from "@codemirror/commands";
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language";
import {
  EditorSelection,
  type EditorState,
  type Line,
  type TransactionSpec,
} from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { SyntaxNode, Tree } from "@lezer/common";

/** What the buttons above the keyboard do. */

function edit(view: EditorView, spec: TransactionSpec): void {
  // `readOnly` only stops the keys and not a transaction.
  if (view.state.readOnly) return;
  view.dispatch({ ...spec, scrollIntoView: true, userEvent: "input" });
  view.focus();
}

const BOLD = "**";
const PAIRS = new Map(
  ["「」", "『』", "（）", "()", "【】", "〈〉", "《》", '""', "''"].map(
    ([open, close]) => [open, close],
  ),
);
const STOP = /[、。，．・：；！？…,.:;!?]/;

/**
 * Whether a character is a letter in the eyes of CommonMark: no space, punctuation or symbol. `**`
 * is not read as a mark between one and a bracket.
 */
function isLetter(character: string): boolean {
  return character !== "" && !/[\s\p{P}\p{S}]/u.test(character);
}

/** Whether a text is in one pair of brackets, unlike `「猫」と「犬」`. */
function isEnclosed(text: string): boolean {
  const open = text[0];
  const close = PAIRS.get(open);
  if (close === undefined || text.length < 2) return false;
  if (open === close) return text.indexOf(close, 1) === text.length - 1;
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === open) depth++;
    else if (text[i] === close) depth--;
    if (depth === 0) return i === text.length - 1;
  }
  return false;
}

type Part = { from: number; to: number };

/** The syntax tree, read as far as a position. */
function treeUpTo(state: EditorState, to: number): Tree {
  return ensureSyntaxTree(state, to, 200) ?? syntaxTree(state);
}

/**
 * Leaves out of a part what `**` cannot be read next to. CommonMark takes none that stands between
 * a bracket and a letter, as in `**「猫」**が`, so the brackets and stops there stay outside:
 * `「**猫**」が`. A pair of brackets is never split.
 */
function withoutBrackets(state: EditorState, part: Part): Part {
  let { from, to } = part;
  while (to - from > 1) {
    const text = state.sliceDoc(from, to);
    const first = text[0];
    const last = text.slice(-1);
    const before = isLetter(state.sliceDoc(Math.max(from - 1, 0), from));
    const after = isLetter(state.sliceDoc(to, to + 1));
    if ((before || after) && isEnclosed(text)) {
      from++;
      to--;
    } else if (after && STOP.test(last)) {
      to--;
    } else if (before && STOP.test(first)) {
      from++;
    } else {
      break;
    }
  }
  return { from, to };
}

/** The lines that a selection touches. */
function selectedLines(state: EditorState, { from, to }: Part): Line[] {
  const lines: Line[] = [];
  for (let at = from; at <= to; ) {
    const line = state.doc.lineAt(at);
    lines.push(line);
    at = line.to + 1;
  }
  return lines;
}

/** What a line starts with that is not its words: `- `, `1. `, `## `, `> `, `- [ ] `. */
const LINE_START = /^(?:\s|>|#{1,6}\s|(?:[-*+]|\d+[.)])\s(?:\[[ xX]\]\s)?)*/;

/**
 * The words of the selection on each line, because a mark does not reach over a paragraph. The marks
 * at the start of a line, spaces at the ends and a `**` at the ends are not among them.
 */
function selectedWords(state: EditorState): Part[] {
  const { main } = state.selection;
  return selectedLines(state, main).flatMap((line) => {
    const start = LINE_START.exec(line.text)?.[0].length ?? 0;
    const from = Math.max(main.from, line.from + start);
    const to = Math.min(main.to, line.to);
    if (from >= to) return [];
    const text = state.sliceDoc(from, to);
    const words = text.replace(/^(?:\s|\*\*)+|(?:\s|\*\*)+$/g, "");
    if (words === "") return [];
    const at = from + text.indexOf(words);
    if (!canBeBold(state, at, words)) return [];
    return [{ from: at, to: at + words.length }];
  });
}

/** Whether marks make words bold: not in code, and not around a photo or the row of a table. */
function canBeBold(state: EditorState, at: number, words: string): boolean {
  const names = new Set<string>();
  let node: SyntaxNode | null = treeUpTo(state, at + 1).resolveInner(at, 1);
  for (; node !== null; node = node.parent) names.add(node.name);
  const isText = ![
    "FencedCode",
    "CodeBlock",
    "HTMLBlock",
    "HorizontalRule",
  ].some((name) => names.has(name));
  const isPhoto = names.has("Image") && words.startsWith("![");
  return isText && !isPhoto && !(names.has("Table") && words.includes("|"));
}

/** The bold words that a part touches, with their marks. */
function boldAround(state: EditorState, { from, to }: Part): Part[] {
  const found: Part[] = [];
  treeUpTo(state, to).iterate({
    from,
    to,
    enter(node) {
      if (node.name !== "StrongEmphasis") return;
      if (node.from < to && node.to > from) {
        found.push({ from: node.from, to: node.to });
      }
    },
  });
  const outside = { from: from - BOLD.length, to: to + BOLD.length };
  const isMarked =
    outside.from >= 0 &&
    state.sliceDoc(outside.from, from) === BOLD &&
    state.sliceDoc(to, outside.to) === BOLD;
  // Marks that are not read as bold, such as those of `**猫（ねこ）**は`, can be taken away too.
  return found.length === 0 && isMarked ? [outside] : found;
}

/**
 * Makes the selected words bold, or not bold when all of them are. Words that are bold in part
 * become bold as a whole.
 */
function boldWords(view: EditorView): void {
  const { state } = view;
  const parts = selectedWords(state).map((part) => {
    const bold = boldAround(state, part);
    const isBold = bold.some(
      ({ from, to }) => from <= part.from && to >= part.to,
    );
    return { part, bold, isBold };
  });
  if (parts.length === 0) return;
  const isOff = parts.every(({ isBold }) => isBold);
  const changes: { from: number; to: number; insert: string }[] = [];
  let start = state.doc.length;
  let end = 0;
  for (const { part, bold, isBold } of parts) {
    let { from, to } = part;
    if (isOff || !isBold) {
      for (const words of bold) {
        for (const at of [words.from, words.to - BOLD.length]) {
          changes.push({ from: at, to: at + BOLD.length, insert: "" });
        }
        if (!isOff) {
          from = Math.min(from, words.from + BOLD.length);
          to = Math.max(to, words.to - BOLD.length);
        }
      }
    }
    if (!isOff && !isBold) {
      ({ from, to } = withoutBrackets(state, { from, to }));
      changes.push({ from, to: from, insert: BOLD });
      changes.push({ from: to, to, insert: BOLD });
    }
    start = Math.min(start, from);
    end = Math.max(end, to);
  }
  const set = state.changes(changes);
  // The marks stay outside, so that the next press finds the same words.
  const selection = { anchor: set.mapPos(start, 1), head: set.mapPos(end, -1) };
  edit(view, { changes: set, selection });
}

/**
 * Puts a mark on both sides of the selection, or takes it away when it is already there. At the end
 * of marked words, the cursor steps out of them, so that the button works like a switch.
 */
function wrap(view: EditorView, mark: string): void {
  const { state } = view;
  edit(
    view,
    state.changeByRange((range) => {
      const outerFrom = range.from - mark.length;
      const outerTo = range.to + mark.length;
      const isBeforeMark = state.sliceDoc(range.to, outerTo) === mark;
      if (
        outerFrom >= 0 &&
        state.sliceDoc(outerFrom, range.from) === mark &&
        isBeforeMark
      ) {
        return {
          changes: [
            { from: outerFrom, to: range.from },
            { from: range.to, to: outerTo },
          ],
          range: EditorSelection.range(outerFrom, range.to - mark.length),
        };
      }
      const line = state.doc.lineAt(range.from);
      const marksBefore =
        state.sliceDoc(line.from, range.from).split(mark).length - 1;
      if (range.empty && isBeforeMark && marksBefore % 2 === 1) {
        return { range: EditorSelection.cursor(outerTo) };
      }
      return {
        changes: [
          { from: range.from, insert: mark },
          { from: range.to, insert: mark },
        ],
        range: EditorSelection.range(
          range.from + mark.length,
          range.to + mark.length,
        ),
      };
    }),
  );
}

/** Puts other marks at the start of every line of the selection. */
function rewriteStarts(
  view: EditorView,
  rewrite: (texts: string[]) => { old: string; next: string }[],
): void {
  const { selection } = view.state;
  const lines = selectedLines(view.state, selection.main);
  const starts = rewrite(lines.map((line) => line.text));
  const changes = view.state.changes(
    starts.map(({ old, next }, index) => ({
      from: lines[index].from,
      to: lines[index].from + old.length,
      insert: next,
    })),
  );
  // The cursor stays behind a mark that is put right where it is.
  edit(view, { changes, selection: selection.map(changes, 1) });
}

/** What makes a blank line above and below something that takes the place of `from` to `to`. */
function gaps(
  state: EditorState,
  from: number,
  to: number,
): { above: string; below: string } {
  const before = state.sliceDoc(0, from);
  const after = state.sliceDoc(to);
  const missing = (text: string, side: "endsWith" | "startsWith") =>
    text[side]("\n\n") ? "" : text[side]("\n") ? "\n" : "\n\n";
  return {
    above: before === "" ? "" : missing(before, "endsWith"),
    below: missing(after, "startsWith"),
  };
}

/** The marks around words. Half of a pair is only text, so a pair is never split. */
const PAIRED =
  /^(?:Emphasis|StrongEmphasis|Strikethrough|InlineCode|Link|Image)$/;

/** A part with the whole of the marks that it cuts, and with the mark that its first line starts with. */
function withMarks(state: EditorState, part: Part): Part {
  let { from, to } = part;
  const cut = boldAround(state, part);
  treeUpTo(state, to).iterate({
    from,
    to,
    enter(node) {
      if (!PAIRED.test(node.name)) return;
      if (node.from < part.to && node.to > part.from) {
        cut.push({ from: node.from, to: node.to });
      }
    },
  });
  for (const mark of cut) {
    from = Math.min(from, mark.from);
    to = Math.max(to, mark.to);
  }
  const line = state.doc.lineAt(from);
  const start = LINE_START.exec(line.text)?.[0].length ?? 0;
  return { from: from <= line.from + start ? line.from : from, to };
}

/**
 * Inserts lines of their own at the cursor, with a blank line above and below: Markdown between
 * HTML tags is only read as Markdown with one (docs/markdown.md).
 *
 * @param before What is above the cursor afterwards.
 * @param after What is below it.
 */
function insertBlock(view: EditorView, before: string, after: string): void {
  const { state } = view;
  const { main } = state.selection;
  const { from, to } = main.empty ? main : withMarks(state, main);
  const first = state.doc.lineAt(from);
  const last = state.doc.lineAt(to);
  const selected = state.sliceDoc(from, to);
  const start =
    first.text.trim() === "" && selected === "" ? first.from : last.to;
  // A selection is moved into the block. Without one, the line of the cursor stays above it.
  const [at, end] = selected === "" ? [start, last.to] : [from, to];
  const { above, below } = gaps(state, at, end);
  const lead = above + before;
  edit(view, {
    changes: {
      from: at,
      to: end,
      insert: lead + selected + after + below,
    },
    selection: { anchor: at + lead.length + selected.length },
  });
}

const HEADINGS = ["", "## ", "### "];
/** The indentation of a line with its mark of a heading or a list, which only one of them can be. */
const START = /^(\s*)((?:#{1,6}|[-*+]|\d+[.)])\s+)?/;
const FENCE = "```";
const ADDRESS = /^https?:\/\/\S+$/;

export const commands = {
  /** Goes from plain text to `##`, to `###` and back. */
  heading(view: EditorView): void {
    rewriteStarts(view, (texts) => {
      const mark = /^#{1,6} /.exec(texts[0])?.[0] ?? "";
      const next = HEADINGS[(HEADINGS.indexOf(mark) + 1) % HEADINGS.length];
      return texts.map((text) => ({
        old: START.exec(text)?.[0] ?? "",
        next: text.trim() === "" && texts.length > 1 ? "" : next,
      }));
    });
  },

  bold(view: EditorView): void {
    if (view.state.selection.main.empty) wrap(view, BOLD);
    else boldWords(view);
  },

  list(view: EditorView): void {
    rewriteStarts(view, (texts) => {
      const isItem = (text: string) => /^\s*[-*+]\s/.test(text);
      const skips = (text: string) => text.trim() === "" && texts.length > 1;
      const all = texts.every((text) => isItem(text) || skips(text));
      return texts.map((text) => {
        const [old = "", indent = ""] = START.exec(text) ?? [];
        if (skips(text)) return { old: "", next: "" };
        if (all) return { old, next: "" };
        return isItem(text)
          ? { old: "", next: "" }
          : { old, next: `${indent}- ` };
      });
    });
  },

  /**
   * Makes a link with the cursor where the next thing goes in: the address of selected words, or the
   * words of a selected address.
   */
  link(view: EditorView): void {
    const { from, to } = view.state.selection.main;
    const selected = view.state.sliceDoc(from, to);
    const isAddress = ADDRESS.test(selected);
    const insert = isAddress ? `[](${selected})` : `[${selected}]()`;
    edit(view, {
      changes: { from, to, insert },
      selection:
        isAddress || selected === ""
          ? { anchor: from + 1 }
          : { anchor: from + insert.length - 1 },
    });
  },

  /**
   * An address that is pasted over words becomes their link, over the words of a link its new
   * target, and into the empty `[]()` of the button its target.
   *
   * @returns Whether it was, and nothing else is to be pasted.
   */
  pasteLink(view: EditorView, pasted: string): boolean {
    const { state } = view;
    const { from, to } = state.selection.main;
    const address = pasted.trim();
    if (!ADDRESS.test(address)) return false;
    if (from === to) {
      if (from === 0 || state.sliceDoc(from - 1, from + 3) !== "[]()") {
        return false;
      }
      edit(view, { changes: { from: from + 2, insert: address } });
      return true;
    }
    const selected = state.sliceDoc(from, to);
    if (/[\n[\]]/.test(selected) || ADDRESS.test(selected)) return false;
    let node: SyntaxNode | null = treeUpTo(state, to).resolveInner(from, 1);
    for (; node !== null; node = node.parent) {
      // An address in code or in the target of a link is only text.
      if (
        /^(?:URL|Autolink|Image|InlineCode|FencedCode|CodeBlock)$/.test(
          node.name,
        )
      ) {
        return false;
      }
      if (node.name !== "Link") continue;
      const target = node.getChild("URL");
      if (target === null || target.from < to) return false;
      const { from: at, to: end } = target;
      edit(view, { changes: { from: at, to: end, insert: address } });
      return true;
    }
    const insert = `[${selected}](${address})`;
    edit(view, {
      changes: { from, to, insert },
      selection: { anchor: from + insert.length },
    });
    return true;
  },

  /** Code in a line, or a block of code on an empty line. */
  code(view: EditorView): void {
    const { from, to } = view.state.selection.main;
    const line = view.state.doc.lineAt(from);
    const selected = view.state.sliceDoc(from, to);
    if (line.text.trim() === "" || selected.includes("\n")) {
      insertBlock(view, `${FENCE}\n`, `\n${FENCE}`);
    } else {
      wrap(view, "`");
    }
  },

  note(view: EditorView): void {
    insertBlock(view, '<aside class="note">\n\n', "\n\n</aside>");
  },

  details(view: EditorView): void {
    insertBlock(
      view,
      "<details>\n<summary>見出し</summary>\n\n",
      "\n\n</details>",
    );
  },

  /**
   * Puts photos below the line of a position. The author may be writing elsewhere by then, so the
   * focus stays where it is.
   *
   * @param isWriting Whether the author is in the text. When the cursor is still at the position,
   *   it then moves below the photos, into a paragraph of its own: right below a photo, what is
   *   typed would become a part of its paragraph.
   */
  photos(
    view: EditorView,
    names: readonly string[],
    position: number,
    isWriting: boolean,
  ): void {
    const { state } = view;
    if (state.readOnly) return;
    const line = state.doc.lineAt(position);
    const from = line.text.trim() === "" ? line.from : line.to;
    const { above, below } = gaps(state, from, line.to);
    const lead = above + names.map((name) => `![](${name})`).join("\n\n");
    const follows = isWriting && state.selection.main.head === position;
    const isLast = line.to === state.doc.length;
    const room = follows && !isLast ? `\n\n${below}` : below;
    view.dispatch({
      changes: { from, to: line.to, insert: lead + room },
      selection: follows ? { anchor: from + lead.length + 2 } : undefined,
      scrollIntoView: follows,
      userEvent: "input",
    });
  },

  undo(view: EditorView): void {
    undo(view);
    view.focus();
  },

  redo(view: EditorView): void {
    redo(view);
    view.focus();
  },
};
