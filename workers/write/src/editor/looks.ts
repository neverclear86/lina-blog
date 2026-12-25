import { syntaxTree } from "@codemirror/language";
import {
  type EditorState,
  type Extension,
  type Line,
  type Range,
  StateEffect,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  type EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";

/**
 * Markdown that looks like the result while it is written. The marks are hidden until the cursor
 * comes to them: `##` and `>` with the line, `**` and the target of a link with the words that they
 * belong to, because a paragraph of Japanese is one line that would jump as a whole. The text is
 * only given classes and never drawn as HTML, so a tag in an article does nothing here.
 */

const HEADINGS: Record<string, string> = {
  ATXHeading1: "h2",
  ATXHeading2: "h2",
  ATXHeading3: "h3",
  ATXHeading4: "h4",
  ATXHeading5: "h4",
  ATXHeading6: "h4",
  // A line of `---` right below words makes them a heading, which is seldom meant.
  SetextHeading1: "h2",
  SetextHeading2: "h2",
};

const INLINE: Record<string, string> = {
  StrongEmphasis: "strong",
  Emphasis: "em",
  Strikethrough: "del",
  InlineCode: "code",
  Link: "link",
  Autolink: "link",
};

const MARKS = new Set([
  "HeaderMark",
  "EmphasisMark",
  "CodeMark",
  "StrikethroughMark",
  "LinkMark",
  "QuoteMark",
]);

/** The point in the place of the `-` of a list. */
class Point extends WidgetType {
  override eq(): boolean {
    return true;
  }

  toDOM(): HTMLElement {
    const point = document.createElement("span");
    point.className = "look-point";
    point.textContent = "・";
    return point;
  }
}

const HIDDEN = Decoration.replace({});
const POINT = Decoration.replace({ widget: new Point() });
const MARK = Decoration.mark({ class: "look-mark" });
/** The mark of a list while it is shown, as wide as the {@link Point}. */
const LIST_MARK = Decoration.mark({ class: "look-list-mark" });

function touches(state: EditorState, from: number, to: number): boolean {
  return state.selection.ranges.some(
    (range) => range.from <= to && range.to >= from,
  );
}

/** Tells whether the cursor, or a part of the selection, is on the line. */
export function touchesLine(state: EditorState, line: Line): boolean {
  return touches(state, line.from, line.to);
}

/** Whether a link has no words or no target. Without its marks nobody would find it again. */
function isUnfinished(state: EditorState, link: SyntaxNode): boolean {
  const text = state.sliceDoc(link.from, link.to);
  return /^\[\s*\]|\]\((?:https?:\/\/)?\)$/.test(text);
}

function decorate(view: EditorView): DecorationSet {
  const { state } = view;
  const found: Range<Decoration>[] = [];
  const styleLines = (from: number, to: number, name: string) => {
    for (let at = from; at <= to; ) {
      const line = state.doc.lineAt(at);
      found.push(Decoration.line({ class: `look-${name}` }).range(line.from));
      at = line.to + 1;
    }
  };

  const isShown = (words: SyntaxNode) =>
    (view.hasFocus && touches(state, words.from, words.to)) ||
    (words.name === "Link" && isUnfinished(state, words));

  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter(node) {
        const { name } = node;
        // The photos have a view of their own (photos.ts).
        if (name === "Image") return false;
        const line = state.doc.lineAt(node.from);
        const active = view.hasFocus && touchesLine(state, line);

        if (name in HEADINGS) {
          styleLines(node.from, node.from, HEADINGS[name]);
        } else if (name === "FencedCode" || name === "CodeBlock") {
          styleLines(node.from, node.to, "codeblock");
        } else if (name === "Table") {
          styleLines(node.from, node.to, "table");
        } else if (name === "Blockquote") {
          styleLines(node.from, node.to, "quote");
        } else if (name === "HTMLBlock" || name === "HTMLTag") {
          found.push(
            Decoration.mark({ class: "look-tag" }).range(node.from, node.to),
          );
        } else if (name === "HorizontalRule") {
          found.push(MARK.range(node.from, node.to));
        } else if (name in INLINE) {
          found.push(
            Decoration.mark({ class: `look-${INLINE[name]}` }).range(
              node.from,
              node.to,
            ),
          );
        } else if (name === "ListMark") {
          styleLines(node.from, node.from, "item");
          if (/[-*+]/.test(state.sliceDoc(node.from, node.to))) {
            const mark = active ? LIST_MARK : POINT;
            found.push(mark.range(node.from, Math.min(node.to + 1, line.to)));
          }
        } else if (name === "URL") {
          // The target of `[text](target)`. An address written as it is stays.
          const link = node.node.parent;
          if (link?.name !== "Link") {
            found.push(
              Decoration.mark({ class: "look-link" }).range(node.from, node.to),
            );
          } else if (node.to > node.from) {
            found.push(
              (isShown(link) ? MARK : HIDDEN).range(node.from, node.to),
            );
          }
        } else if (MARKS.has(name) && node.to > node.from) {
          const parent = node.node.parent;
          const stays =
            parent?.name === "FencedCode" ||
            parent?.name.startsWith("Setext") === true;
          const shown =
            parent !== null && parent.name in INLINE ? isShown(parent) : active;
          if (shown || stays) {
            found.push(MARK.range(node.from, node.to));
          } else {
            // The space after `##` and `>` goes with the mark.
            const space = name === "HeaderMark" || name === "QuoteMark";
            const end =
              space && state.sliceDoc(node.to, node.to + 1) === " "
                ? node.to + 1
                : node.to;
            found.push(HIDDEN.range(node.from, end));
          }
        }
        return undefined;
      },
    });
  }
  return Decoration.set(found, true);
}

/** Says that the button of the mouse has been let go. */
const released = StateEffect.define<null>();

/**
 * Gives the Markdown its looks. Only what is on the screen is worked out.
 *
 * While the button of the mouse is down, no mark appears or goes: the words would move away under
 * the mouse, and what was meant as a click would select them.
 */
export function looks(): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      #isPressed = false;
      #end: AbortController | null = null;
      readonly #view: EditorView;

      constructor(view: EditorView) {
        this.#view = view;
        this.decorations = decorate(view);
      }

      press(): void {
        this.#end?.abort();
        this.#end = new AbortController();
        this.#isPressed = true;
        for (const type of ["mouseup", "dragend", "blur"]) {
          const { signal } = this.#end;
          window.addEventListener(type, () => this.#release(), { signal });
        }
      }

      #release(): void {
        this.#end?.abort();
        this.#isPressed = false;
        this.#view.dispatch({ effects: released.of(null) });
      }

      destroy(): void {
        this.#end?.abort();
      }

      update(update: ViewUpdate) {
        if (this.#isPressed && !update.viewportChanged) {
          this.decorations = this.decorations.map(update.changes);
          return;
        }
        const isReleased = update.transactions.some(({ effects }) =>
          effects.some((effect) => effect.is(released)),
        );
        if (
          isReleased ||
          update.docChanged ||
          update.selectionSet ||
          update.viewportChanged ||
          update.focusChanged ||
          syntaxTree(update.startState) !== syntaxTree(update.state)
        ) {
          this.decorations = decorate(update.view);
        }
      }
    },
    {
      decorations: (plugin) => plugin.decorations,
      eventObservers: {
        mousedown() {
          this.press();
        },
      },
    },
  );
}
