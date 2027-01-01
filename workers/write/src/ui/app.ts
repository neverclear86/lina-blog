import { clearSharedPhotos, sharedPhotos } from "../shell/shared-photos";
import { isOutdated, loadNewest } from "../shell/version";
import type { OpenArticle, Screen, ShowReason } from "../sync/ports";
import { ArticleView } from "./article";
import { openArticleSettings } from "./article-settings";
import type { ButtonKind, Desk, DeskState, Trouble } from "./desk";
import { Dialog } from "./dialog";
import { el, fill, icon } from "./dom";
import { ListView, nameOf } from "./list";
import { openPublish } from "./publish";
import { openSettings } from "./settings";
import { openSetup } from "./setup";
import { isZenKey } from "./zen-key";

const VIM_KEY = "write:vim";
const ZEN_KEY = "write:zen";
/** Says after loading the newest version why the page was loaded again. */
const RELOADED_KEY = "write:reloaded";
/** The last publishing whose failure the author was told of. */
const FAILURE_KEY = "write:failure";

/** The slug in the address, `#/<slug>`, or `null` for the list. */
function slugInAddress(): string | null {
  const match = /^#\/([a-z0-9_-]+)$/.exec(location.hash);
  return match?.[1] ?? null;
}

/** Puts the screens together and moves between them. */
export class App implements Screen {
  readonly #root: HTMLElement;
  readonly #desk: Desk;
  readonly #list: ListView;
  readonly #notices = el("div", { className: "notices" });
  readonly #trouble = el("div", { className: "trouble", role: "alert" });
  readonly #empty: HTMLElement;
  #view: ArticleView | null = null;
  #vim = localStorage.getItem(VIM_KEY) === "1";
  #zen = localStorage.getItem(ZEN_KEY) === "1";
  /** Opening one article after another, never two at once. */
  #opening: Promise<void> = Promise.resolve();
  #troubleShown = "";
  #lateShown: DeskState["late"] = null;
  /** The settings of the open article, or one of its buttons. It closes with the article. */
  #dialog: Dialog | null = null;
  #isPublishing = false;
  #wasSyncing = false;

  /** @param makeDesk Makes the desk, which needs the screen to read from. */
  constructor(root: HTMLElement, makeDesk: (screen: Screen) => Desk) {
    this.#root = root;
    root.classList.toggle("zen", this.#zen);
    this.#list = new ListView({
      onOpen: (slug) => this.go(slug),
      onCreate: () => void this.#create(),
      onSettings: () => this.#openSettings(),
    });
    this.#empty = el("main", { className: "nothing" });
    this.#desk = makeDesk(this);
  }

  async start(): Promise<void> {
    fill(
      this.#root,
      this.#trouble,
      this.#notices,
      this.#list.element,
      this.#empty,
    );
    this.#desk.subscribe(() => this.#render());
    await this.#desk.takeOver();
    this.#render();
    addEventListener("popstate", () => this.#follow());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.#view?.keepPlace();
    });
    // Before the editor: vim keeps the keys that it takes from going any further.
    document.addEventListener("keydown", (event) => this.#onKey(event), {
      capture: true,
    });
    this.#follow();
    if (sessionStorage.getItem(RELOADED_KEY) !== null) {
      sessionStorage.removeItem(RELOADED_KEY);
      this.notify("書く画面を新しい版に替えました。もう一度押してください。");
    }
    if (!this.#desk.state().connected) openSetup(this.#desk);
    void this.#offerSharedPhotos();
  }

  /** Opens an article, or the list. The back gesture of the phone returns from it. */
  go(slug: string | null): void {
    if (slug === slugInAddress()) return;
    this.#setAddress(slug);
    // Going back is told by an event.
    if (slug === slugInAddress()) this.#follow();
  }

  // What the desk asks of the screen. It calls these in the middle of a transaction, so they do
  // their work at once.

  read(): OpenArticle | null {
    return this.#view === null
      ? null
      : { slug: this.#view.slug, text: this.#view.text };
  }

  isComposing(): boolean {
    return this.#view?.composing ?? false;
  }

  replace(text: string): void {
    this.#view?.replace(text);
  }

  show(article: OpenArticle | null, reason: ShowReason): void {
    const before = this.#view?.slug ?? null;
    const view = this.#view;
    if (
      article !== null &&
      view !== null &&
      (reason === "copied" ||
        reason === "renamed" ||
        reason === "restored" ||
        article.slug === before)
    ) {
      // The same text goes on, as another article: the cursor and a conversion stay.
      view.slug = article.slug;
      view.replace(article.text);
    } else {
      this.#dialog?.close();
      view?.close();
      this.#view = article === null ? null : this.#makeView(article);
      this.#root.classList.toggle("has-article", article !== null);
      if (article === null && before !== null) this.#list.focus(before);
    }
    const slug = article?.slug ?? null;
    if (slug !== slugInAddress()) this.#setAddress(slug);
    if (reason === "copied" && before !== null) {
      this.notify(
        "同じ所がほかの端末でも直されていたので、こちらは控えになりました。",
        { label: "元の記事を開く", run: () => this.go(before) },
      );
    } else if (reason === "deleted") {
      this.notify("この記事は、ほかの端末で消されました。");
    }
  }

  /**
   * Shows a message that stays until it is closed.
   *
   * @param action A button that leads on from the message, and closes it.
   */
  notify(
    message: string,
    action?: { label: string; run: () => void },
  ): HTMLElement {
    // The same message again takes the place of the one before.
    for (const shown of this.#notices.children) {
      if (shown.firstChild?.textContent === message) shown.remove();
    }
    const notice = el(
      "div",
      { className: "notice", role: "status" },
      el("p", {}, message),
      action !== undefined &&
        el(
          "button",
          {
            type: "button",
            className: "quiet",
            onclick: () => {
              notice.remove();
              action.run();
            },
          },
          action.label,
        ),
      el(
        "button",
        {
          type: "button",
          className: "icon-button",
          "aria-label": "閉じる",
          onclick: () => notice.remove(),
        },
        icon("close"),
      ),
    );
    this.#notices.append(notice);
    return notice;
  }

  /** Writes the address of an article, without opening it. */
  #setAddress(slug: string | null): void {
    if (slug === null && history.state?.fromList) {
      // Written over, the list would be there twice, and going back would do nothing once.
      history.back();
      return;
    }
    const address = slug === null ? location.pathname : `#/${slug}`;
    // From one article to the next, the way back still leads to the list.
    if (slug !== null && slugInAddress() === null) {
      history.pushState({ fromList: true }, "", address);
    } else {
      history.replaceState(slug === null ? null : history.state, "", address);
    }
  }

  /** Shows what the address names. */
  #follow(): void {
    void this.#inTurn(async () => {
      const slug = slugInAddress();
      if (slug === (this.#view?.slug ?? null)) return;
      const notice = this.#view?.busy
        ? this.notify("写真を入れています。終わったら移ります。")
        : null;
      await this.#view?.settled();
      notice?.remove();
      // The article was removed, or never was on this device.
      if (!(await this.#desk.open(slug))) {
        this.#setAddress(this.#view?.slug ?? null);
      }
    });
  }

  /** Opens and closes articles one after another. */
  #inTurn(work: () => Promise<void>): Promise<void> {
    this.#opening = this.#opening.then(work).catch((error: unknown) => {
      console.error(error);
      this.notify("記事を開けませんでした。");
    });
    return this.#opening;
  }

  #makeView({ slug, text }: OpenArticle): ArticleView {
    const view = new ArticleView({
      slug,
      text,
      vim: this.#vim,
      zen: this.#zen,
      loadPhoto: (slug, name) => this.#desk.loadPhoto(slug, name),
      addPhoto: (photo) => this.#desk.addPhoto(photo),
      onInput: () => this.#desk.typed(),
      onCompositionEnd: () => this.#desk.compositionEnded(),
      onBack: () => this.go(null),
      onZen: () => this.#setZen(!this.#zen),
      onSettings: () => this.#openArticleSettings(),
      onPublish: () => {
        const row = this.#row(view.slug);
        this.#press(row?.published ? "update" : "publish");
      },
      onMessage: (message) => this.notify(message),
    });
    this.#root.append(view.element);
    view.shown();
    return view;
  }

  #row(slug: string) {
    return this.#desk.rows().find((row) => row.slug === slug);
  }

  #render(): void {
    const state = this.#desk.state();
    const view = this.#view;
    const wasSyncing = this.#wasSyncing;
    this.#wasSyncing = state.syncing;
    this.#list.render(this.#desk.rows(), state, view?.slug ?? null);
    this.#empty.hidden = view !== null;
    this.#showTrouble(state.trouble);
    this.#showNews(state);
    if (view === null) {
      document.title = "書く";
      return;
    }
    view.setEditable(state.trouble?.kind !== "elsewhere");
    const row = this.#row(view.slug);
    if (row === undefined) return;
    view.showRow(row);
    document.title = nameOf(row);
    // Another device may have sent the photos that were missing.
    if (wasSyncing && !state.syncing) view.retryPhotos();
  }

  #create(): Promise<void> {
    return this.#inTurn(async () => {
      await this.#view?.settled();
      if (!(await this.#desk.create())) {
        this.notify("記事を作れませんでした。");
      }
    });
  }

  #setVim(on: boolean): void {
    this.#vim = on;
    if (on) localStorage.setItem(VIM_KEY, "1");
    else localStorage.removeItem(VIM_KEY);
    this.#view?.setVim(on);
  }

  #setZen(on: boolean): void {
    this.#zen = on;
    if (on) localStorage.setItem(ZEN_KEY, "1");
    else localStorage.removeItem(ZEN_KEY);
    this.#root.classList.toggle("zen", on);
    this.#view?.setZen(on);
  }

  /** The keys that work wherever the cursor is in the open article. */
  #onKey(event: KeyboardEvent): void {
    if (!isZenKey(event) || this.#view === null) return;
    if (document.querySelector("dialog[open]") !== null) return;
    event.preventDefault();
    this.#setZen(!this.#zen);
  }

  #openArticleSettings(): void {
    const view = this.#view;
    const row = view && this.#row(view.slug);
    if (view === null || !row) return;
    this.#isPublishing = false;
    this.#dialog = openArticleSettings({
      view,
      row,
      seriesNames: this.#desk.rows().map(({ series }) => series),
      onWithdraw: () => this.#press("withdraw"),
      onRevert: (seen) => this.#tell(this.#desk.revert(view.slug, seen)),
      onRemove: (seen) => this.#tell(this.#desk.remove(view.slug, seen)),
    });
  }

  /** Shows why something could not be done, when there is a reason. */
  async #tell(refusal: Promise<string | null>): Promise<void> {
    const reason = await refusal;
    if (reason !== null) this.notify(reason);
  }

  /** Tells of what was found out while the author was writing. */
  #showNews({ late, publication }: DeskState): void {
    if (late !== null && late !== this.#lateShown) {
      const row = this.#row(late.slug);
      const title = row === undefined ? late.slug : nameOf(row);
      const button = late.kind === "withdraw" ? "取り下げ" : "公開";
      this.notify(
        late.out
          ? `「${title}」の${button}は、GitHub に届いていました。`
          : `「${title}」の${button}は、届いていませんでした。もう一度押してください。`,
      );
    }
    this.#lateShown = late;
    if (
      publication?.results.some(({ state }) => state === "failed") &&
      localStorage.getItem(FAILURE_KEY) !== publication.id
    ) {
      localStorage.setItem(FAILURE_KEY, publication.id);
      // The dialog shows it already.
      if (this.#isPublishing && this.#dialog?.isOpen) return;
      this.notify("最後の公開で、出せなかった所があります。", {
        label: "見る",
        run: () => this.#openSettings(),
      });
    }
  }

  #openSettings(): void {
    openSettings({
      desk: this.#desk,
      vim: this.#vim,
      onVim: (on) => this.#setVim(on),
    });
  }

  /**
   * One of the buttons that change what the public sees. The dialog opens at once, so that nothing
   * else can be opened or pressed while the page gets ready.
   */
  #press(kind: ButtonKind): void {
    const view = this.#view;
    if (view === null || this.#dialog?.isOpen) return;
    this.#isPublishing = true;
    this.#dialog = openPublish({
      desk: this.#desk,
      slug: view.slug,
      kind,
      getReady: async () => {
        await view.settled();
        return this.#loadNewest();
      },
      onZenn: (on) => view.setField("zenn", on),
      onMessage: (message) => this.notify(message),
    });
  }

  /**
   * Loads the page again when a newer version is out: the checks of an old one could let through
   * what the workflow refuses.
   *
   * @returns Why that could not be found out or done, or `null` when this is the newest version.
   */
  async #loadNewest(): Promise<string | null> {
    try {
      if (!(await isOutdated())) return null;
    } catch {
      return "いまはつながっていません。電波のある所で、もう一度押してください。";
    }
    await this.#desk.save();
    sessionStorage.setItem(RELOADED_KEY, "1");
    try {
      await loadNewest();
    } catch (error) {
      console.error(error);
      sessionStorage.removeItem(RELOADED_KEY);
      return "書く画面の新しい版を読み込めませんでした。もう一度押してください。";
    }
    // The page is being loaded again.
    return new Promise(() => {});
  }

  async #offerSharedPhotos(): Promise<void> {
    const photos = await sharedPhotos();
    if (photos.length === 0) return;
    const dialog = new Dialog({ title: `写真 ${photos.length} 枚を入れる` });
    const put = async (open: () => void) => {
      dialog.close();
      open();
      await this.#opening;
      if (this.#view === null) return;
      await this.#view.addPhotos(photos);
      await clearSharedPhotos();
    };
    dialog.body.append(
      el(
        "ul",
        { className: "choices" },
        el(
          "li",
          {},
          el(
            "button",
            {
              type: "button",
              className: "row",
              onclick: () => void put(() => void this.#create()),
            },
            "新しい記事",
          ),
        ),
        ...this.#desk
          .rows()
          .filter((row) => !row.published)
          .concat(this.#desk.rows().filter((row) => row.published))
          .map((row) =>
            el(
              "li",
              {},
              el(
                "button",
                {
                  type: "button",
                  className: "row",
                  onclick: () => void put(() => this.go(row.slug)),
                },
                nameOf(row),
              ),
            ),
          ),
      ),
    );
    dialog.foot.append(
      el(
        "button",
        {
          type: "button",
          className: "quiet",
          onclick: async () => {
            dialog.close();
            await clearSharedPhotos();
          },
        },
        "入れない",
      ),
    );
  }

  #showTrouble(trouble: Trouble | null): void {
    // Being offline is no trouble while writing. The foot of the list says it.
    const shown = trouble?.kind === "offline" ? null : trouble;
    const key = JSON.stringify(shown);
    if (key === this.#troubleShown) return;
    this.#troubleShown = key;
    this.#trouble.hidden = shown === null;
    if (shown === null) {
      fill(this.#trouble);
      return;
    }
    const button = (label: string, run: () => void) =>
      el(
        "button",
        { type: "button", className: "secondary", onclick: run },
        label,
      );
    const fixKey = button("鍵を直す", () => openSetup(this.#desk));
    const say = (message: string, ...buttons: HTMLElement[]) =>
      fill(this.#trouble, el("p", {}, message), ...buttons);
    switch (shown.kind) {
      case "elsewhere":
        say(
          "別の画面で開いています。",
          button("こちらで書く", () => void this.#desk.takeOver()),
        );
        break;
      case "full":
        say(
          "端末の空きが無いので、保存できません。閉じると、いま書いた分は消えます。",
          button("文章を写す", () => void this.#copyText()),
        );
        break;
      case "broken":
        say(
          "このブラウザには保存できません。閉じると、いま書いた分は消えます。",
          button("文章を写す", () => void this.#copyText()),
        );
        break;
      case "key":
        say(
          "GitHub の鍵が使えなくなりました。書いたものは端末にあります。",
          fixKey,
        );
        break;
      case "permission":
        say(
          "GitHub の鍵の権限が足りません。書いたものは端末にあります。",
          fixKey,
        );
        break;
      case "repository":
        say(
          `${this.#desk.repository()} が見えません。鍵で選んだリポジトリを確かめてください。`,
          fixKey,
        );
        break;
      case "rebuilt":
        say(
          "リポジトリが作り直されています。どちらの原稿に合わせますか。",
          button(
            "この端末のものを送る",
            () => void this.#desk.resolveRebuilt("device"),
          ),
          button(
            "GitHub に合わせる",
            () => void this.#desk.resolveRebuilt("github"),
          ),
        );
        break;
      case "limit":
        say(
          `GitHub が混んでいるので、${shown.until.toLocaleTimeString("ja-JP", {
            hour: "numeric",
            minute: "2-digit",
          })} まで待っています。書いたものは端末にあります。`,
        );
        break;
      case "other":
        say(
          `同期できませんでした（${shown.message}）。書いたものは端末にあります。`,
          button("もう一度", () => this.#desk.syncNow()),
        );
        break;
    }
  }

  async #copyText(): Promise<void> {
    const text = this.#view?.text;
    if (text === undefined) return;
    try {
      await navigator.clipboard.writeText(text);
      this.notify("写しました。");
    } catch {
      this.notify("写せませんでした。本文を選んで写してください。");
    }
  }
}
