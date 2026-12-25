import type { Desk, PlaceResult } from "./desk";
import { el, fill } from "./dom";

const PLACES: Record<PlaceResult["place"], string> = {
  site: "サイト",
  nostr: "Nostr",
  zenn: "Zenn",
};

const STATES: Record<PlaceResult["state"], string> = {
  working: "作業中",
  done: "できました",
  failed: "失敗",
  unknown: "記録なし",
};

function resultList(results: readonly PlaceResult[]): HTMLElement {
  return el(
    "dl",
    { className: "results" },
    ...results.map(({ place, state, message }) =>
      el(
        "div",
        { className: `result ${state}` },
        el("dt", {}, PLACES[place]),
        el("dd", {}, message || STATES[state]),
      ),
    ),
  );
}

/**
 * Keeps an element filled with the results of the last publishing, and with a button to try again
 * when a place has failed.
 *
 * @param onChange Called after the element has been drawn again.
 * @returns A function that ends it.
 */
export function showResults(
  element: HTMLElement,
  desk: Desk,
  onChange?: (results: readonly PlaceResult[]) => void,
): () => void {
  let isRetrying = false;
  /** Why trying again did not work. */
  let message = "";

  const draw = () => {
    const results = desk.state().publication?.results ?? [];
    const failed = results.some(({ state }) => state === "failed");
    fill(
      element,
      results.length > 0 && resultList(results),
      failed &&
        el(
          "button",
          {
            type: "button",
            className: "secondary",
            disabled: isRetrying,
            onclick: () => void retry(),
          },
          "やり直す",
        ),
      message !== "" && el("p", { role: "alert" }, message),
    );
    onChange?.(results);
  };

  const retry = async () => {
    isRetrying = true;
    message = "";
    draw();
    try {
      const outcome = await desk.retry();
      if (outcome.state === "stopped") message = outcome.reasons.join("");
    } catch (error) {
      console.error(error);
      message = "やり直せませんでした。もう一度押してください。";
    }
    isRetrying = false;
    draw();
  };

  draw();
  return desk.subscribe(draw);
}
