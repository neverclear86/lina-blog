/**
 * What a click on a copy button of a post does: the button of a code block (`ArticleBody.astro`) and
 * the one that copies the address of the post (`ArticleShare.astro`).
 */
import { copyText } from "./code-copy";

/** How long a button shows its result, in milliseconds. */
const RESULT_MS = 2500;

/** What a copy button copies and says. */
export interface CopyButton {
  button: HTMLButtonElement;
  /** Element with `role="status"` that says the result. */
  status: HTMLElement;
  /** Text to copy. */
  text: string;
  /** Message when the text was copied. */
  done: string;
  /** Message when the copy failed. */
  fail: string;
  /** Called when the copy failed. */
  onFail?: () => void;
}

/**
 * Makes a click on `button` copy `text`. The result is on the button as `data-state`, `copied` or
 * `failed`, and in `status` as a message, and both are taken away after `RESULT_MS`.
 */
export function wireCopyButton({
  button,
  status,
  text,
  done,
  fail,
  onFail,
}: CopyButton): void {
  let timer: number | undefined;
  button.addEventListener("click", async () => {
    // Empty the line first, so that the same message is read out again after a second click.
    status.textContent = "";
    const result = await copyText(
      (value) => navigator.clipboard.writeText(value),
      text,
    );
    if (result === "failed") onFail?.();
    button.dataset.state = result;
    status.textContent = result === "copied" ? done : fail;
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      delete button.dataset.state;
      status.textContent = "";
    }, RESULT_MS);
  });
}
