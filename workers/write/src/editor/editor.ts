import {
  defaultKeymap,
  history,
  historyKeymap,
  indentLess,
  indentMore,
} from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import {
  Compartment,
  EditorState,
  type Extension,
  Transaction,
} from "@codemirror/state";
import {
  type Command,
  drawSelection,
  EditorView,
  keymap,
  placeholder,
} from "@codemirror/view";
import { commands } from "./commands";
import { looks } from "./looks";
import { type LoadPhoto, PhotoShelf, photos, SCROLL_MARGIN } from "./photos";
import { textChanges } from "./text-changes";

/** The nonce of the styles that CodeMirror adds. The CSP of public/_headers has the same one. */
export const STYLE_NONCE = "codemirror";

export type EditorOptions = {
  parent: HTMLElement;
  text: string;
  /** The element that the text is scrolled in. */
  scroller: HTMLElement;
  loadPhoto: LoadPhoto;
  vim: boolean;
  /** Shows the text as it is, for an article whose frontmatter has to be put right. */
  plain: boolean;
  /** Called for every change that the author makes, not for those of {@link Editor.replace}. */
  onInput: () => void;
  /** Called once after a Japanese conversion has ended and its text is in the editor. */
  onCompositionEnd: () => void;
  /** Called when the cursor comes into the text. */
  onFocus: () => void;
  /** Called with images that are pasted or dropped. */
  onImages: (files: File[]) => void;
};

/** The images among what is pasted or dropped. */
function imagesOf(data: DataTransfer | null): File[] {
  return [...(data?.files ?? [])].filter((file) =>
    file.type.startsWith("image/"),
  );
}

const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s/;

/** Tab indents an item of a list. Anywhere else it moves to the next control, as on every page. */
function inList(command: Command): Command {
  return (view) => {
    const { doc, selection } = view.state;
    return LIST_ITEM.test(doc.lineAt(selection.main.head).text)
      ? command(view)
      : false;
  };
}

function runs(command: (view: EditorView) => void): Command {
  return (view) => {
    command(view);
    return true;
  };
}

/** A place in the text that moves along with what is written before it. */
export type Place = { position: number };

/** The field for the text of an article. */
export class Editor {
  readonly view: EditorView;
  readonly #shelf: PhotoShelf;
  readonly #scroller: HTMLElement;
  readonly #keys = new Compartment();
  readonly #editable = new Compartment();
  readonly #places = new Set<Place>();
  #isEditable = true;
  /** Whether the author has put the cursor anywhere, now or when the article was open before. */
  #hasCursor = false;
  #vim = false;
  #closed = false;

  constructor(options: EditorOptions) {
    const { parent, text, scroller, loadPhoto, vim, onInput } = options;
    this.#scroller = scroller;
    this.#shelf = new PhotoShelf(loadPhoto, scroller);
    const takeImages = (event: Event, data: DataTransfer | null) => {
      const files = imagesOf(data);
      if (files.length === 0) return false;
      event.preventDefault();
      options.onImages(files);
      return true;
    };
    this.view = new EditorView({
      parent,
      state: EditorState.create({
        doc: text,
        extensions: [
          this.#keys.of([]),
          this.#editable.of([]),
          history(),
          markdown({ base: markdownLanguage }),
          keymap.of([
            { key: "Mod-b", run: runs(commands.bold) },
            { key: "Mod-k", run: runs(commands.link) },
            { key: "Tab", run: inList(indentMore), shift: inList(indentLess) },
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.lineWrapping,
          EditorView.scrollMargins.of(() => SCROLL_MARGIN),
          placeholder("本文"),
          EditorView.cspNonce.of(STYLE_NONCE),
          EditorView.contentAttributes.of({
            "aria-label": "本文",
            lang: "ja",
            autocapitalize: "off",
            spellcheck: "false",
          }),
          photos(this.#shelf),
          options.plain
            ? EditorView.editorAttributes.of({ class: "plain" })
            : looks(),
          EditorView.domEventHandlers({
            paste: (event, view) =>
              takeImages(event, event.clipboardData) ||
              commands.pasteLink(
                view,
                event.clipboardData?.getData("text/plain") ?? "",
              ),
            focus: () => {
              this.#hasCursor = true;
              options.onFocus();
              return false;
            },
            drop: (event) => takeImages(event, event.dataTransfer),
            compositionend: () => {
              this.#afterComposition(options.onCompositionEnd);
              return false;
            },
          }),
          EditorView.updateListener.of((update) => {
            const typed = update.transactions.some(
              (transaction) =>
                transaction.docChanged &&
                transaction.annotation(Transaction.remote) !== true,
            );
            if (update.docChanged) {
              for (const place of this.#places) {
                place.position = update.changes.mapPos(place.position, 1);
              }
            }
            if (typed) onInput();
          }),
        ],
      }),
    });
    this.#shelf.attach(this.view);
    if (vim) void this.setVim(true);
  }

  get text(): string {
    return this.view.state.doc.toString();
  }

  /** Whether a Japanese conversion is under way. The text must not be replaced then. */
  get composing(): boolean {
    return this.view.composing;
  }

  /**
   * Shows another text. Only what differs changes, the cursor stays where it was, and "undo" does
   * not take it back.
   */
  replace(text: string): void {
    const changes = textChanges(this.text, text);
    if (changes.length === 0) return;
    this.view.dispatch({
      changes,
      annotations: [
        Transaction.addToHistory.of(false),
        Transaction.remote.of(true),
      ],
    });
  }

  /** Asks again for the photos that this device did not have. */
  retryPhotos(): void {
    this.#shelf.retryMissing();
  }

  /**
   * Remembers where something goes in that is not ready yet: the cursor, or the end when the author
   * has not been in the text. {@link Editor.release} ends it.
   */
  hold(): Place {
    const { doc, selection } = this.view.state;
    const position = this.#hasCursor ? selection.main.head : doc.length;
    const place = { position };
    this.#places.add(place);
    return place;
  }

  release(place: Place): void {
    this.#places.delete(place);
  }

  /** Where the author is: the cursor, if there was one, and the first line on the screen. */
  whereabouts(): { cursor: number | null; first: number } {
    const { top } = this.#scroller.getBoundingClientRect();
    const { left } = this.view.contentDOM.getBoundingClientRect();
    const first = this.view.posAtCoords({ x: left + 1, y: top + 1 }, false);
    const { head } = this.view.state.selection.main;
    return { cursor: this.#hasCursor ? head : null, first };
  }

  /** Goes back to where the author was, without taking the focus. */
  goTo({ cursor, first }: { cursor: number | null; first: number }): void {
    const { length } = this.view.state.doc;
    if (cursor !== null) this.#hasCursor = true;
    this.view.dispatch({
      selection: { anchor: Math.min(cursor ?? 0, length) },
      effects:
        first > 0
          ? EditorView.scrollIntoView(Math.min(first, length), {
              y: "start",
              yMargin: 0,
            })
          : [],
    });
  }

  /**
   * Brings the line of the cursor back into sight after the keyboard has taken some room, but not
   * when the author had scrolled away from it.
   *
   * @param before The height of the scroller before.
   */
  showCursor(before: number): void {
    if (!this.view.hasFocus) return;
    const { head } = this.view.state.selection.main;
    const at = this.view.coordsAtPos(head);
    const { top } = this.#scroller.getBoundingClientRect();
    if (at === null || at.bottom < top || at.top > top + before) return;
    this.view.dispatch({ effects: EditorView.scrollIntoView(head) });
  }

  setEditable(editable: boolean): void {
    if (editable === this.#isEditable) return;
    this.#isEditable = editable;
    const extension: Extension = editable
      ? []
      : [EditorView.editable.of(false), EditorState.readOnly.of(true)];
    this.view.dispatch({ effects: this.#editable.reconfigure(extension) });
  }

  /** Turns the keys of vim on or off. They are only loaded when they are used. */
  async setVim(on: boolean): Promise<void> {
    this.#vim = on;
    const extension: Extension = on
      ? [(await import("@replit/codemirror-vim")).vim(), drawSelection()]
      : [];
    // It may have been turned off again while the keys were loading.
    if (this.#closed || on !== this.#vim) return;
    this.view.dispatch({ effects: this.#keys.reconfigure(extension) });
  }

  focus(): void {
    this.view.focus();
  }

  close(): void {
    this.#closed = true;
    this.view.destroy();
    this.#shelf.close();
  }

  /**
   * CodeMirror reads the last characters of a conversion shortly after `compositionend`, and on
   * Android the next one may already have begun.
   */
  #afterComposition(done: () => void): void {
    setTimeout(() => {
      if (!this.#closed && !this.composing) done();
    }, 50);
  }
}
