import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { wireCopyButton } from "./copy-button";

/** Wires a button that has only what `wireCopyButton` uses, and returns what a test looks at. */
function wired(writeText: (text: string) => Promise<void>) {
  let click = async () => {};
  const button = {
    dataset: {} as DOMStringMap,
    addEventListener: (_type: string, run: () => Promise<void>) => {
      click = run;
    },
  };
  const status = { textContent: "" };
  const onFail = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  wireCopyButton({
    button: button as unknown as HTMLButtonElement,
    status: status as HTMLElement,
    text: "bun run build",
    done: "コピーしました",
    fail: "コピーできませんでした",
    onFail,
  });
  return { button, status, onFail, click: () => click() };
}

describe("wireCopyButton", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("コピーできると、data-state を copied にして文言を出し、しばらくすると両方を消す", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    const { button, status, onFail, click } = wired(writeText);
    await click();
    expect(writeText).toHaveBeenCalledWith("bun run build");
    expect(button.dataset.state).toBe("copied");
    expect(status.textContent).toBe("コピーしました");
    expect(onFail).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(button.dataset).not.toHaveProperty("state");
    expect(status.textContent).toBe("");
  });

  it("コピーできないと、data-state を failed にして文言を出し、onFail を呼ぶ", async () => {
    const { button, status, onFail, click } = wired(() =>
      Promise.reject(new Error("denied")),
    );
    await click();
    expect(button.dataset.state).toBe("failed");
    expect(status.textContent).toBe("コピーできませんでした");
    expect(onFail).toHaveBeenCalledOnce();
  });

  it("続けて押すと、同じ文言も読み直すよう一度消し、結果を出す時間を最後の 1 回から数える", async () => {
    const { button, status, click } = wired(() => Promise.resolve());
    await click();
    vi.advanceTimersByTime(2000);
    const second = click();
    expect(status.textContent).toBe("");
    await second;
    vi.advanceTimersByTime(2000);
    expect(button.dataset.state).toBe("copied");
    expect(status.textContent).toBe("コピーしました");
    vi.advanceTimersByTime(500);
    expect(button.dataset).not.toHaveProperty("state");
  });
});
