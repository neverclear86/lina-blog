import { formatJstDate } from "../../../../src/lib/jst-date";
import type { ArticleRow, DeskState } from "./desk";
import { el, fill, icon } from "./dom";

export const UNTITLED = "無題";

/** What an article is called in the list and in messages. */
export function nameOf({ title, broken }: ArticleRow): string {
  return title || (broken ? "読めない記事" : UNTITLED);
}

/** Newest first. An article whose slug has no day comes last. */
function byDate(a: ArticleRow, b: ArticleRow): number {
  return (
    (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0) ||
    b.slug.localeCompare(a.slug)
  );
}

/** The one thing to know about an article in the list, or `null`. */
export function rowMark(
  row: ArticleRow,
): { text: string; strong: boolean } | null {
  if (row.checking) return { text: "確かめています", strong: false };
  if (row.changed) return { text: "直しあり", strong: true };
  if (row.unsent) return { text: "未送信", strong: false };
  return null;
}

/** The list of the articles: drafts above, public articles below. */
export class ListView {
  readonly element: HTMLElement;
  readonly #rows = el("div", { className: "rows" });
  readonly #state = el("p", { className: "list-state", role: "status" });
  readonly #onOpen: (slug: string) => void;
  #drawn = "";

  constructor(options: {
    onOpen: (slug: string) => void;
    onCreate: () => void;
    onSettings: () => void;
  }) {
    this.#onOpen = options.onOpen;
    this.element = el(
      "nav",
      { className: "list", "aria-label": "記事の一覧" },
      el(
        "header",
        { className: "bar" },
        el("h1", { className: "bar-title" }, "書く"),
        el(
          "button",
          {
            type: "button",
            className: "icon-button",
            "aria-label": "設定",
            onclick: options.onSettings,
          },
          icon("gear"),
        ),
      ),
      this.#rows,
      el(
        "footer",
        { className: "list-foot" },
        this.#state,
        el(
          "button",
          { type: "button", className: "primary", onclick: options.onCreate },
          icon("plus"),
          "新しく書く",
        ),
      ),
    );
  }

  render(
    rows: readonly ArticleRow[],
    state: DeskState,
    current: string | null,
  ): void {
    this.#state.textContent = stateText(state);
    // Every save and sync comes by here. A button that is made anew between the press and the
    // release of the mouse would never be clicked.
    const drawn = JSON.stringify([rows, current, rows.length === 0 && state]);
    if (drawn === this.#drawn) return;
    this.#drawn = drawn;
    const sorted = [...rows].sort(byDate);
    const group = (title: string, items: ArticleRow[]) =>
      items.length > 0 &&
      el(
        "section",
        { className: "group" },
        el("h2", {}, title),
        el(
          "ul",
          {},
          ...items.map((row) => this.#row(row, row.slug === current)),
        ),
      );
    const focused = document.activeElement;
    const slug =
      focused instanceof HTMLElement && this.#rows.contains(focused)
        ? focused.dataset.slug
        : undefined;
    fill(
      this.#rows,
      group(
        "下書き",
        sorted.filter((row) => !row.published),
      ),
      group(
        "公開中",
        sorted.filter((row) => row.published),
      ),
      rows.length === 0 &&
        el(
          "p",
          { className: "empty" },
          state.syncing ? "読み込んでいます" : "まだ記事がありません",
        ),
    );
    // Drawing the list again must not take the focus from the row it was on.
    if (slug !== undefined) {
      this.#rows
        .querySelector<HTMLElement>(`[data-slug="${CSS.escape(slug)}"]`)
        ?.focus({ preventScroll: true });
    }
  }

  /** Puts the focus on an article, after it was closed. */
  focus(slug: string): void {
    this.#rows
      .querySelector<HTMLElement>(`[data-slug="${CSS.escape(slug)}"]`)
      ?.focus({ preventScroll: true });
  }

  #row(row: ArticleRow, isCurrent: boolean): HTMLElement {
    const mark = rowMark(row);
    const button = el(
      "button",
      {
        type: "button",
        className: "row",
        "aria-current": isCurrent && "true",
        onclick: () => this.#onOpen(row.slug),
      },
      el(
        "span",
        { className: row.title ? "row-title" : "row-title untitled" },
        nameOf(row),
      ),
      el(
        "span",
        { className: "row-note" },
        row.date !== null && formatJstDate(row.date),
        mark !== null &&
          el(
            "span",
            { className: mark.strong ? "mark strong" : "mark" },
            mark.text,
          ),
      ),
    );
    button.dataset.slug = row.slug;
    return el("li", {}, button);
  }
}

/** What the foot of the list says about the sync. Nothing, when all is well. */
export function stateText(state: DeskState): string {
  if (!state.connected) return "この端末の中だけに保存しています";
  const unsent = state.unsent > 0 ? `未送信 ${state.unsent}` : "";
  if (state.trouble?.kind === "offline") {
    return ["圏外", unsent].filter(Boolean).join("・");
  }
  return state.syncing ? "同期しています" : unsent;
}
