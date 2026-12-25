import { el, icon } from "./dom";

export type DialogOptions = {
  title: string;
  /** Whether a press beside the dialog leaves it open, because what was typed would be lost. */
  stays?: boolean;
  /** Called after the dialog has closed, whichever way. */
  onClose?: () => void;
};

/**
 * A dialog over the page. The page behind it cannot be reached until it is closed, with its button,
 * the Escape key or the back gesture of Android.
 */
export class Dialog {
  readonly body = el("div", { className: "dialog-body" });
  readonly foot = el("div", { className: "dialog-foot" });
  readonly #element: HTMLDialogElement;

  constructor({ title, stays = false, onClose }: DialogOptions) {
    const heading = el(
      "h2",
      { className: "dialog-title", tabIndex: -1 },
      title,
    );
    this.#element = el(
      "dialog",
      { className: "dialog", "aria-label": title },
      el(
        "header",
        { className: "bar" },
        heading,
        el(
          "button",
          {
            type: "button",
            className: "icon-button",
            "aria-label": "閉じる",
            onclick: () => this.close(),
          },
          icon("close"),
        ),
      ),
      this.body,
      this.foot,
    );
    this.#element.addEventListener("close", () => {
      this.#element.remove();
      onClose?.();
    });
    // A selection that is drawn out of a field also ends beside the dialog.
    let isPressedBeside = false;
    this.#element.addEventListener("pointerdown", (event) => {
      isPressedBeside = event.target === this.#element;
    });
    this.#element.addEventListener("click", (event) => {
      const isBeside = isPressedBeside && event.target === this.#element;
      if (isBeside && !stays) this.close();
    });
    document.body.append(this.#element);
    this.#element.showModal();
    // Not the first input: on a phone that would bring up the keyboard over the dialog.
    heading.focus();
  }

  get isOpen(): boolean {
    return this.#element.open;
  }

  close(): void {
    this.#element.close();
  }

  onClosed(run: () => void): void {
    this.#element.addEventListener("close", run);
  }
}

/** Why something could not be done, read out as soon as it is shown. */
export function reasonList(reasons: readonly string[]): HTMLElement {
  return el(
    "ul",
    { className: "reasons", role: "alert" },
    ...reasons.map((reason) => el("li", {}, reason)),
  );
}

/**
 * Asks before something that cannot be undone.
 *
 * @param over The dialog that asks. The question closes with it, and the answer is then no.
 */
export function ask(
  over: Dialog,
  title: string,
  message: string,
  action: string,
): Promise<boolean> {
  return new Promise((resolve) => {
    let answer = false;
    const dialog = new Dialog({ title, onClose: () => resolve(answer) });
    over.onClosed(() => dialog.close());
    dialog.body.append(el("p", {}, message));
    dialog.foot.append(
      el(
        "button",
        { type: "button", className: "quiet", onclick: () => dialog.close() },
        "やめる",
      ),
      el(
        "button",
        {
          type: "button",
          className: "danger",
          onclick: () => {
            answer = true;
            dialog.close();
          },
        },
        action,
      ),
    );
  });
}
