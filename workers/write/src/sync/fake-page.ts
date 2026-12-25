/** What the tests use in place of a browser: a screen without a DOM, and a clock that stands still. */

import { readArticle } from "../../../../src/lib/article/article-text";
import type { Clock, OpenArticle, Screen, ShowReason } from "./ports";
import { mainText, normalize } from "./settle";

/** A screen that holds the open article, and notices what must not be done to it. */
export class FakeScreen implements Screen {
  open: OpenArticle | null = null;
  composing = false;
  /** The article that was open before the last `show`. */
  previous: OpenArticle | null = null;
  readonly #onShow: (reason: ShowReason) => void;
  readonly #onProblem: (problem: string) => void;

  constructor(
    onShow: (reason: ShowReason) => void = () => {},
    onProblem = (problem: string): void => {
      throw new Error(problem);
    },
  ) {
    this.#onShow = onShow;
    this.#onProblem = onProblem;
  }

  read() {
    return this.open;
  }

  isComposing() {
    return this.composing;
  }

  /** Does what the author does: changes the text on the screen. */
  type(change: (text: string) => string): void {
    if (this.open === null) return;
    this.open = { slug: this.open.slug, text: change(this.open.text) };
  }

  #checkBody(to: string) {
    const from = this.open?.text ?? "";
    // In a copy with broken frontmatter, the `published` line has to go even then.
    const draft = from.replace(/^published:.*\n/gm, "");
    if (readArticle(from) === null && to === draft) return;
    if (mainText(normalize(from)) !== mainText(normalize(to))) {
      this.#onProblem("the text moved while composing");
    }
  }

  replace(text: string, part: "fields" | "all") {
    if (this.open === null) throw new Error("No article is open.");
    if (part === "fields" && mainText(this.open.text) !== mainText(text)) {
      this.#onProblem("the body changed with the fields");
    }
    if (this.composing) this.#checkBody(text);
    this.open = { slug: this.open.slug, text };
  }

  show(article: OpenArticle | null, reason: ShowReason) {
    if (this.composing && reason !== "opened" && reason !== "restored") {
      this.#checkBody(article?.text ?? "");
    }
    this.previous = this.open;
    this.open = article;
    if (reason === "opened") this.composing = false;
    this.#onShow(reason);
  }
}

let pages = 0;

/** A clock whose time only passes when a test says so. */
export class FakeClock implements Clock {
  time = Date.UTC(2026, 11, 25);
  #timers: { at: number; callback: () => void }[] = [];
  #count = 0;
  readonly #name: string;

  /** @param name Tells the slugs of one device from those of another. */
  constructor(name = "device") {
    this.#name = name.padEnd(5, "0").slice(0, 5);
  }

  now() {
    return this.time;
  }

  after(ms: number, callback: () => void) {
    const timer = { at: this.time + ms, callback };
    this.#timers.push(timer);
    return () => {
      this.#timers = this.#timers.filter((it) => it !== timer);
    };
  }

  newId() {
    return `page${++pages}`;
  }

  newSlug() {
    return `20261225-${this.#name}${(++this.#count).toString(36)}`;
  }

  /** How long until each timer goes off. */
  get waiting(): number[] {
    return this.#timers.map(({ at }) => at - this.time).sort((a, b) => a - b);
  }

  /** Lets the time pass, and everything run that the timers start. */
  async pass(ms: number): Promise<void> {
    const end = this.time + ms;
    for (;;) {
      await new Promise((resolve) => setImmediate(resolve));
      const next = this.#timers
        .filter(({ at }) => at <= end)
        .sort((a, b) => a.at - b.at)[0];
      if (next === undefined) break;
      this.time = Math.max(this.time, next.at);
      this.#timers = this.#timers.filter((it) => it !== next);
      next.callback();
    }
    this.time = end;
  }
}
