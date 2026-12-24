// What follows the $ of the logo. Moving to another section shows its command. Commands can really
// be typed here, and typing can begin from anywhere.
import type { Command } from "../lines";

const root = document.documentElement;
/** How many characters can be typed, and how many of them are shown */
const MOST = 80,
  SEEN = 26;

export class Prompt {
  private text = "";
  private timer = 0;
  /**
   * Whether the last thing was a press by mouse or finger. After a press, typing may begin even
   * while a link is still selected
   */
  private clicked = false;
  /** Commands that were typed, recalled with ↑ */ private log: string[] = [];
  private back = 0;
  private ran = -1e9;
  /**
   * @param el the element that shows the typed characters (just right of the logo)
   * @param list the available commands
   * @param words the commands Tab can complete
   * @param run runs the matching command; receives undefined if there is none
   * @param shown whether the prompt is shown. In a narrow window it is not, and the keys are left
   * alone
   */
  constructor(
    private el: HTMLElement,
    private list: readonly Command[],
    private words: readonly string[],
    private run: (c: Command | undefined, typed: string) => void,
    private shown: () => boolean,
  ) {
    addEventListener("keydown", (e) => this.key(e));
    addEventListener("pointerdown", () => (this.clicked = true), {
      capture: true,
    });
  }

  private key(e: KeyboardEvent) {
    const t = e.target as HTMLElement;
    if (!this.shown()) return;
    if (
      e.isComposing ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      t.closest?.("input, textarea, select, [contenteditable]")
    )
      return;
    // While Tab is selecting links and buttons, this is not taken as the start of typing. With the
    // logo selected, one can type there
    if (e.key === "Tab" && !this.text) this.clicked = false;
    const char = e.key.length === 1,
      start =
        char &&
        e.key !== " " &&
        (this.clicked || !!t.closest?.(".logo") || !t.closest?.("a, button")),
      recall =
        this.log.length && (this.text || performance.now() - this.ran < 8000);
    if (e.key === "Enter" && this.text) this.enter();
    else if (e.key === "Backspace" && this.text)
      this.type(this.text.slice(0, -1));
    else if (e.key === "Escape" && this.text) this.type("");
    else if (e.key === "Tab" && this.text) this.complete();
    else if (e.key === "ArrowUp" && recall)
      this.recall(Math.max(0, this.back - 1));
    else if (e.key === "ArrowDown" && this.text && this.back < this.log.length)
      this.recall(this.back + 1);
    // The key is still taken after the length limit is reached. Letting it through here would make
    // a following space jump to the next section
    else if (char && (this.text || start))
      this.type((this.text + e.key).slice(0, MOST));
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }

  /** Show the n-th command typed before */
  private recall(n: number) {
    this.back = n;
    this.type(this.log[n] ?? "");
  }
  /** Complete as far as the continuation is unambiguous. With no candidates, leave it as it is */
  private complete() {
    const hits = this.words.filter((w) =>
      w.startsWith(this.text.toLowerCase()),
    );
    if (!hits.length) return this.type(this.text);
    let n = this.text.length;
    while (hits.every((w) => w.length > n && w[n] === hits[0][n])) n++;
    this.type(hits[0].slice(0, n));
  }

  private enter() {
    const typed = this.text.trim().replace(/\s+/g, " "),
      hit = this.list.find((c) => c.match.test(typed));
    if (this.log.at(-1) !== typed) this.log.push(typed);
    this.back = this.log.length;
    this.ran = performance.now();
    this.type("");
    this.run(hit, typed);
    if (hit) this.echo(typed);
    else this.show(`command not found: ${typed.split(" ")[0]}`, 1800, true);
  }

  private type(text: string) {
    this.text = text;
    // Do not let one accidentally touched character capture Space and Enter forever
    this.show(text, text.length < 3 ? 4000 : 15000);
  }
  /** Show the command just run for a moment */
  echo(text: string) {
    if (!this.text) this.show(text, 1100);
  }
  private show(text: string, ms: number, err = false) {
    clearTimeout(this.timer);
    this.el.textContent =
      text.length > SEEN ? `…${text.slice(1 - SEEN)}` : text;
    this.el.classList.toggle("err", err);
    root.classList.toggle("typing", text !== "");
    if (!text) return;
    this.timer = window.setTimeout(() => {
      this.text = "";
      this.show("", 0);
    }, ms);
  }
}
