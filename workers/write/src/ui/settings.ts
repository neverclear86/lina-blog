import { pageVersion } from "../shell/version";
import { toggle } from "./article-settings";
import type { Desk } from "./desk";
import { Dialog } from "./dialog";
import { el, fill } from "./dom";
import { showResults } from "./results";
import { openSetup } from "./setup";

export type SettingsOptions = {
  desk: Desk;
  vim: boolean;
  onVim: (on: boolean) => void;
};

/** The settings of this device. */
export function openSettings({ desk, vim, onVim }: SettingsOptions): void {
  const dialog = new Dialog({
    title: "設定",
    onClose: () => {
      unsubscribe();
      endResults();
    },
  });
  const github = el("section", {});
  const results = el("div", {});
  const last = el("section", {}, el("h3", {}, "最後の公開"), results);
  const storage = el("p", { className: "hint" });

  const show = () => {
    const state = desk.state();
    fill(
      github,
      el("h3", {}, "GitHub"),
      el(
        "p",
        {},
        state.connected
          ? `${desk.repository()} につながっています`
          : "まだつながっていません。書いたものは、この端末の中だけにあります。",
      ),
      el(
        "button",
        {
          type: "button",
          className: "secondary",
          onclick: () => {
            dialog.close();
            openSetup(desk);
          },
        },
        state.connected ? "鍵を替える" : "つなぐ",
      ),
    );
  };
  const endResults = showResults(results, desk, ({ length }) => {
    last.hidden = length === 0;
  });
  const unsubscribe = desk.subscribe(show);
  show();
  void desk.persisted().then((persisted) => {
    storage.textContent = persisted
      ? "ブラウザは、この画面の保存を勝手に消しません。"
      : "空きが減ると、ブラウザがこの画面の保存を消すことがあります。端末に入れる（ホーム画面に追加する）と、消えにくくなります。";
  });

  dialog.body.append(
    github,
    last,
    el(
      "section",
      {},
      el("h3", {}, "この端末"),
      toggle("vim のキー操作", vim, onVim),
      storage,
      pageVersion !== null &&
        el("p", { className: "hint" }, `版 ${pageVersion}`),
    ),
  );
}
