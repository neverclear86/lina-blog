import { commands } from "../editor/commands";
import { Editor } from "../editor/editor";
import type { LoadPhoto } from "../editor/photos";
import { PhotoError, preparePhoto } from "../photo/prepare-photo";
import {
  type ArticleOnScreen,
  joinScreen,
  KINDS,
  readFields,
  splitForScreen,
  writeField,
} from "./article-fields";
import type { ArticleRow } from "./desk";
import { el, fill, type IconName, icon } from "./dom";
import { rowMark } from "./list";
import { keepPlace, placeOf } from "./places";

export type ArticleViewOptions = {
  slug: string;
  text: string;
  vim: boolean;
  zen: boolean;
  /** Called with the slug, which changes when the article becomes a copy or goes out. */
  loadPhoto: (slug: string, name: string) => ReturnType<LoadPhoto>;
  addPhoto: (photo: Blob) => Promise<string>;
  onInput: () => void;
  onCompositionEnd: () => void;
  onBack: () => void;
  /** The button that turns the zen mode on and off. */
  onZen: () => void;
  onSettings: () => void;
  /** The button at the top right: publish or update. */
  onPublish: () => void;
  onMessage: (message: string) => void;
};

/** How long the author has to stop before a frontmatter that can be read again becomes fields. */
const REPAIR_MS = 1000;

/** The open article: its title, its kinds and its text, with the buttons above the keyboard. */
export class ArticleView {
  readonly element: HTMLElement;
  slug: string;

  readonly #options: ArticleViewOptions;
  readonly #title: HTMLTextAreaElement;
  readonly #kinds = new Map<string, HTMLButtonElement>();
  readonly #fields: HTMLElement;
  readonly #broken: HTMLElement;
  readonly #state = el("p", { className: "article-state", role: "status" });
  readonly #zen: HTMLButtonElement;
  readonly #settings: HTMLButtonElement;
  readonly #publish: HTMLButtonElement;
  readonly #page: HTMLElement;
  readonly #tools: HTMLElement;
  /** The buttons that change the text. They wait until the author has put the cursor into it. */
  readonly #marks: HTMLButtonElement[] = [];
  readonly #resized: ResizeObserver;
  readonly #host = el("div", { className: "editor" });
  readonly #file: HTMLInputElement;
  #editor: Editor;
  #head: string;
  #tail: string;
  #isBroken: boolean;
  /** Whether a Japanese conversion is under way in the title. */
  #composing = false;
  #vim: boolean;
  /** Whether the cursor has been in the text since it is shown. */
  #isInText = false;
  #isEditable = true;
  /** The height of the page, to tell when the keyboard takes some of it. */
  #height = 0;
  #repairing: ReturnType<typeof setTimeout> | undefined;
  #isChecking = false;
  #photos: Promise<void> = Promise.resolve();

  constructor(options: ArticleViewOptions) {
    this.#options = options;
    this.slug = options.slug;
    this.#vim = options.vim;

    this.#title = el("textarea", {
      className: "title",
      rows: 1,
      placeholder: "題名",
      "aria-label": "題名",
      enterKeyHint: "next",
      oninput: () => {
        this.#fitTitle();
        this.setField("title", this.#title.value.replace(/\s*\n\s*/g, " "));
      },
      onkeydown: (event: KeyboardEvent) => {
        if (event.key !== "Enter" || event.isComposing) return;
        event.preventDefault();
        this.#editor.focus();
      },
      onfocus: () => this.#enableMarks(false),
      onblur: () => this.#enableMarks(this.#isInText),
      oncompositionstart: () => {
        this.#composing = true;
      },
      oncompositionend: () => {
        this.#composing = false;
        // The input event that carries the last characters comes first in every browser but Safari.
        setTimeout(options.onCompositionEnd, 0);
      },
    });
    const kinds = el("div", {
      className: "kinds",
      role: "group",
      "aria-label": "種類",
    });
    for (const kind of KINDS) {
      const button = el(
        "button",
        {
          type: "button",
          className: "kind",
          onclick: () => this.#toggleKind(kind),
        },
        kind,
      );
      this.#kinds.set(kind, button);
      kinds.append(button);
    }
    this.#fields = el("div", { className: "fields" }, this.#title, kinds);
    this.#broken = el(
      "p",
      { className: "broken", role: "alert" },
      "先頭の設定（--- の間）を読めないので、そのまま出しています。直すと公開できます。",
    );
    this.#publish = el("button", {
      type: "button",
      className: "primary",
      onclick: options.onPublish,
    });
    this.#file = el("input", {
      type: "file",
      accept: "image/*",
      multiple: true,
      hidden: true,
      onchange: () => {
        const files = [...(this.#file.files ?? [])];
        this.#file.value = "";
        void this.addPhotos(files);
      },
    });

    this.#zen = el(
      "button",
      {
        type: "button",
        className: "icon-button zen-button",
        title: "禅モード（Ctrl+\\）",
        "aria-label": "禅モード",
        "aria-pressed": String(options.zen),
        onclick: options.onZen,
        // Keeps the focus in the text, so that the keyboard of the phone stays.
        onmousedown: (event: MouseEvent) => event.preventDefault(),
      },
      icon("zen"),
    );
    this.#settings = el(
      "button",
      {
        type: "button",
        className: "icon-button",
        title: "記事の設定",
        "aria-label": "記事の設定",
        onclick: options.onSettings,
      },
      icon("more"),
    );
    this.#page = el(
      "div",
      {
        className: "page",
        onclick: (event: MouseEvent) => this.#clickBeside(event),
      },
      this.#broken,
      this.#fields,
      this.#host,
    );
    this.#tools = this.#toolbar();
    this.element = el(
      "main",
      { className: "article" },
      el(
        "header",
        { className: "bar" },
        el(
          "button",
          {
            type: "button",
            className: "icon-button back",
            "aria-label": "一覧に戻る",
            onclick: options.onBack,
          },
          icon("back"),
        ),
        this.#state,
        this.#zen,
        this.#settings,
        this.#publish,
      ),
      this.#page,
      this.#tools,
      this.#file,
    );

    const parts = splitForScreen(options.text);
    this.#head = parts.head;
    this.#tail = parts.tail;
    this.#isBroken = parts.broken;
    this.#editor = this.#makeEditor(parts.body);
    this.#showFields();
    this.#resized = new ResizeObserver(() => {
      const before = this.#height;
      this.#height = this.#page.clientHeight;
      this.#fitTitle();
      if (this.#height < before) this.#editor.showCursor(before);
    });
  }

  get text(): string {
    return joinScreen(this.#parts());
  }

  get head(): string {
    return this.#head;
  }

  get body(): string {
    return this.#editor.text;
  }

  get broken(): boolean {
    return this.#isBroken;
  }

  /** Whether a Japanese conversion is under way in the title or in the text. */
  get composing(): boolean {
    return this.#composing || this.#editor.composing;
  }

  /** Called once the view is on the page, when sizes can be measured. */
  shown(): void {
    this.#fitTitle();
    this.#resized.observe(this.#page);
    const place = placeOf(this.slug);
    if (place !== null) this.#editor.goTo(place);
    if (this.#title.value === "" && this.#editor.text === "") {
      (this.#isBroken ? this.#editor : this.#title).focus();
    }
  }

  /** Remembers where the author is in the article, for the next time that it is opened. */
  keepPlace(): void {
    keepPlace(this.slug, this.#editor.whereabouts());
  }

  /** Shows a text that came from the sync. {@link ArticleView.text} is exactly that text then. */
  replace(text: string): void {
    const parts = splitForScreen(text);
    if (parts.broken !== this.#isBroken) {
      // The editor changes between the whole article and its body, which is not one text any more.
      this.#editor.close();
      this.#isBroken = parts.broken;
      this.#editor = this.#makeEditor(parts.body);
      this.#editor.setEditable(this.#isEditable);
    } else {
      this.#editor.replace(parts.body);
    }
    this.#head = parts.head;
    this.#tail = parts.tail;
    this.#showFields();
  }

  /** Changes a field of the frontmatter as the author does it. */
  setField(
    name: string,
    value: string | boolean | readonly string[] | null,
  ): void {
    this.setHead(writeField(this.#head, name, value));
  }

  setHead(head: string): void {
    if (head === this.#head) return;
    this.#head = head;
    this.#showFields();
    this.#options.onInput();
  }

  /** Shows what the list knows of the article. */
  showRow(row: ArticleRow): void {
    const mark = rowMark(row);
    fill(this.#state, mark?.text ?? (row.published && "公開中"));
    this.#state.classList.toggle("strong", mark?.strong === true);
    this.#publish.textContent = row.published ? "更新する" : "公開する";
    // A public article without changes has nothing to update.
    this.#publish.hidden = row.published && !row.changed;
    this.#isChecking = row.checking;
    this.#enable();
  }

  setVim(on: boolean): void {
    this.#vim = on;
    void this.#editor.setVim(on);
  }

  /** Called after the page has hidden or shown what the zen mode leaves out. */
  setZen(on: boolean): void {
    this.#zen.setAttribute("aria-pressed", String(on));
    const focused = document.activeElement;
    if (focused?.checkVisibility() !== false) return;
    // The focus does not stay on something that is not there to be seen. It goes to the text: on the
    // button, the next space would turn the zen mode off again.
    this.#editor.focus();
    // A text that cannot be written in now takes no focus.
    if (document.activeElement === focused) this.#zen.focus();
  }

  setEditable(editable: boolean): void {
    this.#isEditable = editable;
    this.#editor.setEditable(editable);
    this.#title.readOnly = !editable;
    this.#tools.inert = !editable;
    for (const button of this.#kinds.values()) button.disabled = !editable;
    this.element.classList.toggle("locked", !editable);
    this.#enable();
  }

  retryPhotos(): void {
    this.#editor.retryPhotos();
  }

  /** Shrinks photos and puts them where the cursor is. */
  addPhotos(files: readonly File[]): Promise<void> {
    if (files.length === 0) return this.#photos;
    // Shrinking takes a while, and the author may go on writing somewhere else.
    const editor = this.#editor;
    const place = editor.hold();
    this.#photos = this.#photos.then(async () => {
      const names: string[] = [];
      this.element.setAttribute("aria-busy", "true");
      for (const file of files) {
        try {
          // The photo is on the device before the text names it.
          const photo = await preparePhoto(file);
          names.push(await this.#options.addPhoto(photo));
        } catch (error) {
          this.#options.onMessage(
            error instanceof PhotoError
              ? error.message
              : `「${file.name}」を保存できませんでした。`,
          );
        }
      }
      while (this.composing) await new Promise((done) => setTimeout(done, 100));
      this.element.removeAttribute("aria-busy");
      editor.release(place);
      if (names.length === 0) return;
      const { view } = this.#editor;
      commands.photos(
        view,
        names,
        editor === this.#editor ? place.position : view.state.doc.length,
        document.activeElement === view.contentDOM,
      );
    });
    return this.#photos;
  }

  /** Waits for photos that are still being shrunk, so that none is lost when the view closes. */
  settled(): Promise<void> {
    return this.#photos;
  }

  /** Whether {@link ArticleView.settled} has something to wait for. */
  get busy(): boolean {
    return this.element.hasAttribute("aria-busy");
  }

  close(): void {
    clearTimeout(this.#repairing);
    this.keepPlace();
    this.#resized.disconnect();
    this.#editor.close();
    this.element.remove();
  }

  #parts(): ArticleOnScreen {
    return {
      head: this.#head,
      body: this.#editor.text,
      tail: this.#tail,
      broken: this.#isBroken,
    };
  }

  #makeEditor(body: string): Editor {
    this.#isInText = false;
    this.#enableMarks(false);
    return new Editor({
      parent: this.#host,
      text: body,
      vim: this.#vim,
      plain: this.#isBroken,
      scroller: this.#page,
      loadPhoto: (name) => this.#options.loadPhoto(this.slug, name),
      onInput: () => {
        this.#options.onInput();
        if (this.#isBroken) this.#repairSoon();
      },
      onCompositionEnd: this.#options.onCompositionEnd,
      onFocus: () => {
        this.#isInText = true;
        this.#enableMarks(true);
      },
      onImages: (files) => void this.addPhotos(files),
    });
  }

  /** Shows the fields again once the author has put the frontmatter right and stops typing. */
  #repairSoon(): void {
    clearTimeout(this.#repairing);
    this.#repairing = setTimeout(() => {
      if (this.composing) this.#repairSoon();
      else if (!splitForScreen(this.text).broken) this.replace(this.text);
    }, REPAIR_MS);
  }

  #showFields(): void {
    this.#fields.hidden = this.#isBroken;
    this.#broken.hidden = !this.#isBroken;
    if (this.#isBroken) return;
    const { title, tags } = readFields(this.#head);
    // Writing the same value again would move the cursor.
    if (!this.#composing && this.#title.value.trim() !== title.trim()) {
      this.#title.value = title;
      this.#fitTitle();
    }
    for (const [kind, button] of this.#kinds) {
      button.setAttribute("aria-pressed", String(tags.includes(kind)));
    }
  }

  #toggleKind(kind: string): void {
    const { tags } = readFields(this.#head);
    this.setField(
      "tags",
      tags.includes(kind)
        ? tags.filter((tag) => tag !== kind)
        : [...tags, kind],
    );
  }

  #fitTitle(): void {
    this.#title.style.height = "auto";
    this.#title.style.height = `${this.#title.scrollHeight}px`;
  }

  #enable(): void {
    this.#settings.disabled = !this.#isEditable;
    this.#publish.disabled = this.#isChecking || !this.#isEditable;
  }

  #enableMarks(enabled: boolean): void {
    for (const button of this.#marks) button.disabled = !enabled;
  }

  /** The space beside and below the text belongs to the text. */
  #clickBeside(event: MouseEvent): void {
    if (event.target !== this.#page && event.target !== this.#host) return;
    // The end of a selection that was drawn with the mouse.
    if (getSelection()?.isCollapsed === false) return;
    const { view } = this.#editor;
    const { left, top, bottom } = view.contentDOM.getBoundingClientRect();
    const anchor =
      event.clientY > bottom
        ? view.state.doc.length
        : view.posAtCoords(
            { x: left + 1, y: Math.max(event.clientY, top + 1) },
            false,
          );
    view.dispatch({ selection: { anchor } });
    view.focus();
  }

  #toolbar(): HTMLElement {
    const button = (label: string, run: () => void, name?: IconName) =>
      el(
        "button",
        {
          type: "button",
          className: name ? `tool tool-${name}` : "tool tool-text",
          title: name && label,
          "aria-label": name && label,
          onclick: run,
        },
        name ? icon(name) : label,
      );
    type Name = Exclude<keyof typeof commands, "photos" | "pasteLink">;
    const mark = (label: string, name: Name, look?: IconName) => {
      const made = button(label, () => commands[name](this.#editor.view), look);
      this.#marks.push(made);
      return made;
    };
    // The title has a history of its own, which only the browser can go through.
    const step = (name: "undo" | "redo") => () => {
      if (document.activeElement === this.#title) document.execCommand(name);
      else commands[name](this.#editor.view);
    };
    const toolbar = el(
      "div",
      { className: "tools", role: "toolbar", "aria-label": "書式" },
      button("写真を入れる", () => this.#file.click(), "photo"),
      mark("見出し", "heading", "heading"),
      mark("太字", "bold", "bold"),
      mark("リスト", "list", "list"),
      mark("リンク", "link", "link"),
      mark("コード", "code", "code"),
      button("元に戻す", step("undo"), "undo"),
      button("やり直す", step("redo"), "redo"),
      mark("補足", "note"),
      mark("折りたたみ", "details"),
    );
    // Keeps the focus in the text, so that the keyboard of the phone stays.
    for (const type of ["pointerdown", "mousedown"]) {
      toolbar.addEventListener(type, (event) => event.preventDefault());
    }
    return toolbar;
  }
}
