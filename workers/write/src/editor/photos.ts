import {
  type EditorState,
  type Extension,
  type Range,
  StateEffect,
  StateField,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  WidgetType,
} from "@codemirror/view";
import { FILE_NAME } from "../../../../src/lib/article/article-syntax";
import { touchesLine } from "./looks";

/** Gives the photo of a name, or `null` when it is neither on this device nor to be fetched. */
export type LoadPhoto = (name: string) => Promise<Blob | null>;

/** What is known of a photo of the open article. */
type Photo =
  | { state: "loading" }
  | { state: "missing" }
  | { state: "ready"; url: string; width: number; height: number };

/** What stays free around the cursor, which also keeps its line off the bar of buttons. */
export const SCROLL_MARGIN = { top: 16, bottom: 32 };

/** A line that is only a photo, `![text](name)`. */
const PHOTO_LINE = /^!\[((?:[^\]\\]|\\.)*)\]\(([^()\s]+)\)[ \t]*$/;

/** Says that something about the photos became known, so that they are drawn again. */
const photosChanged = StateEffect.define<null>();

/**
 * The photos of the open article. A photo is asked for when its line is first drawn, and its object
 * URL lives until {@link PhotoShelf.close}.
 */
export class PhotoShelf {
  readonly #load: LoadPhoto;
  readonly #scroller: HTMLElement;
  readonly #photos = new Map<string, Photo>();
  /** The photos to draw again in the next frame. */
  readonly #changed: string[] = [];
  #view: EditorView | null = null;
  #closed = false;

  /** @param scroller The element that the text is scrolled in. */
  constructor(load: LoadPhoto, scroller: HTMLElement) {
    this.#load = load;
    this.#scroller = scroller;
  }

  attach(view: EditorView): void {
    this.#view = view;
  }

  get(name: string): Photo {
    const known = this.#photos.get(name);
    if (known !== undefined) return known;
    const loading: Photo = { state: "loading" };
    this.#photos.set(name, loading);
    void this.#fetch(name);
    return loading;
  }

  /** Asks again for the photos that could not be read. They look the same until one is there. */
  retryMissing(): void {
    for (const [name, photo] of this.#photos) {
      if (photo.state === "missing") void this.#fetch(name);
    }
  }

  close(): void {
    this.#closed = true;
    for (const photo of this.#photos.values()) {
      if (photo.state === "ready") URL.revokeObjectURL(photo.url);
    }
    this.#photos.clear();
  }

  async #fetch(name: string): Promise<void> {
    let photo: Photo = { state: "missing" };
    try {
      const blob = await this.#load(name);
      if (blob !== null) photo = await measure(blob);
    } catch (error) {
      // It is shown as missing. The text stays as it is.
      console.error(error);
    }
    if (this.#closed) {
      if (photo.state === "ready") URL.revokeObjectURL(photo.url);
      return;
    }
    const known = this.#photos.get(name)?.state;
    if (known === "ready" || known === photo.state) {
      // Asked for twice at the same time, or still not there.
      if (photo.state === "ready") URL.revokeObjectURL(photo.url);
      return;
    }
    this.#photos.set(name, photo);
    if (this.#changed.length === 0) requestAnimationFrame(() => this.#draw());
    this.#changed.push(name);
  }

  /** Draws the photos that arrived since the last frame, all at once. */
  #draw(): void {
    const names = this.#changed.splice(0);
    const view = this.#view;
    if (view === null || this.#closed) return;
    const still = holdStill(view, this.#scroller, names);
    view.dispatch({ effects: [photosChanged.of(null), ...still] });
  }
}

/**
 * Keeps the text on the screen where it is while a photo above it takes its size. CodeMirror does
 * so itself only while it has the focus, and it turns off what the browser would do.
 */
function holdStill(
  view: EditorView,
  scroller: HTMLElement,
  names: readonly string[],
): StateEffect<unknown>[] {
  // Lets CodeMirror finish what it has still to measure, which can scroll too.
  view.lineBlockAtHeight(0);
  const { top, bottom } = scroller.getBoundingClientRect();
  const hidden = top - view.documentTop;
  if (view.hasFocus || hidden <= 0) return [];
  let line = view.lineBlockAtHeight(hidden);
  // The first line that starts on the screen, because the one above may be the photo itself.
  if (line.top < hidden && line.to < view.state.doc.length) {
    const next = view.lineBlockAt(line.to + 1);
    if (next.top < hidden + bottom - top) line = next;
  }
  const above = view.state.sliceDoc(0, line.from);
  const isAbove = names.some((name) => above.includes(`](${name})`));
  // Where the scroll is measured from. It is not the top of the line, which is higher than its text.
  const at = view.coordsAtPos(line.from);
  if (!isAbove || at === null) return [];
  const yMargin = at.top - top - SCROLL_MARGIN.top;
  return [EditorView.scrollIntoView(line.from, { y: "start", yMargin })];
}

/** Reads the size first, so that the text below does not jump when the photo is drawn. */
async function measure(blob: Blob): Promise<Photo> {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
  const { naturalWidth: width, naturalHeight: height } = image;
  return { state: "ready", url, width, height };
}

class PhotoWidget extends WidgetType {
  readonly name: string;
  readonly alt: string;
  readonly photo: Photo;

  constructor(name: string, alt: string, photo: Photo) {
    super();
    this.name = name;
    this.alt = alt;
    this.photo = photo;
  }

  override eq(other: PhotoWidget): boolean {
    return (
      other.name === this.name &&
      other.alt === this.alt &&
      other.photo === this.photo
    );
  }

  override get estimatedHeight(): number {
    if (this.photo.state !== "ready") return 104;
    const width = Math.min(innerWidth - 32, 720, this.photo.width);
    const height = (width * this.photo.height) / this.photo.width;
    return Math.min(height, innerHeight * 0.7) + 64;
  }

  override ignoreEvent(): boolean {
    return true;
  }

  toDOM(view: EditorView): HTMLElement {
    const figure = document.createElement("figure");
    figure.className = "photo";
    const lineOf = () => view.state.doc.lineAt(view.posAtDOM(figure));
    const button = (label: string, className: string, onClick: () => void) => {
      const made = document.createElement("button");
      made.type = "button";
      made.className = className;
      made.textContent = label;
      made.addEventListener("click", onClick);
      return made;
    };

    if (this.photo.state === "ready") {
      const image = new Image(this.photo.width, this.photo.height);
      image.src = this.photo.url;
      image.alt = this.alt;
      image.draggable = false;
      image.addEventListener("click", () => {
        view.dispatch({ selection: { anchor: lineOf().to } });
        view.focus();
      });
      figure.append(image);
    } else {
      const blank = document.createElement("p");
      blank.className = "photo-blank";
      blank.textContent =
        this.photo.state === "loading"
          ? "読み込んでいます"
          : "この端末ではまだ見られません";
      figure.append(blank);
    }

    const caption = document.createElement("figcaption");
    caption.append(
      // The words for those who cannot see the photo are written between the brackets.
      button(this.alt || "説明を書く", "photo-alt", () => {
        const line = lineOf();
        const from = line.from + 2;
        const end = PHOTO_LINE.exec(line.text)?.[1].length ?? 0;
        view.dispatch({
          selection: { anchor: from, head: from + end },
          scrollIntoView: true,
        });
        view.focus();
      }),
      button("消す", "photo-remove", () => {
        if (view.state.readOnly) return;
        const line = lineOf();
        view.dispatch({
          changes: {
            from: line.from,
            to: Math.min(line.to + 1, view.state.doc.length),
          },
          userEvent: "delete",
        });
      }),
    );
    figure.append(caption);
    return figure;
  }
}

function decorate(state: EditorState, shelf: PhotoShelf): DecorationSet {
  const found: Range<Decoration>[] = [];
  for (let number = 1; number <= state.doc.lines; number++) {
    const line = state.doc.line(number);
    const match = PHOTO_LINE.exec(line.text);
    if (match === null || !FILE_NAME.test(match[2])) continue;
    const [, alt, name] = match;
    const widget = new PhotoWidget(name, alt, shelf.get(name));
    found.push(
      touchesLine(state, line)
        ? Decoration.widget({ widget, block: true, side: 1 }).range(line.to)
        : Decoration.replace({ widget, block: true }).range(line.from, line.to),
    );
  }
  return Decoration.set(found);
}

/** Shows a photo in the place of its line, and below the line while the cursor is on it. */
export function photos(shelf: PhotoShelf): Extension {
  return StateField.define<DecorationSet>({
    create: (state) => decorate(state, shelf),
    update: (value, transaction) =>
      transaction.docChanged ||
      transaction.selection !== undefined ||
      transaction.effects.some((effect) => effect.is(photosChanged))
        ? decorate(transaction.state, shelf)
        : value,
    provide: (field) => EditorView.decorations.from(field),
  });
}
