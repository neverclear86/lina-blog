import { articleUrl } from "../../../../src/lib/article/article-url";
import { isZennTarget } from "../../../../src/lib/article/zenn-article";
import { readFields, splitForScreen } from "./article-fields";
import { toggle } from "./article-settings";
import type {
  ButtonKind,
  Checked,
  Desk,
  Outcome,
  Preparation,
  Proposal,
} from "./desk";
import { Dialog, reasonList } from "./dialog";
import { el, fill } from "./dom";
import { lineChanges } from "./line-changes";
import { showResults } from "./results";

const TITLES: Record<ButtonKind, string> = {
  publish: "公開する",
  update: "更新する",
  withdraw: "取り下げる",
};

const SENT: Record<ButtonKind, string> = {
  publish: "公開を送りました。",
  update: "更新を送りました。",
  withdraw: "取り下げを送りました。",
};

export type PublishOptions = {
  desk: Desk;
  slug: string;
  kind: ButtonKind;
  /**
   * Makes sure that this page may publish at all, before anything is synced.
   *
   * @returns Why it may not, or `null`.
   */
  getReady: () => Promise<string | null>;
  /** Writes `zenn` into the open article. */
  onZenn: (on: boolean) => void;
  /** Tells what became of the button when the dialog was closed before the answer. */
  onMessage: (message: string) => void;
};

/**
 * Takes the author through a button: syncing and checking, looking over what goes out, and the
 * results. The article cannot be edited while the dialog is open, so what goes out is what was
 * looked over.
 */
export function openPublish(options: PublishOptions): Dialog {
  const { desk, slug, kind } = options;
  let endResults = () => {};
  let proposal: Proposal | null = null;
  const dialog = new Dialog({
    title: TITLES[kind],
    onClose: () => {
      endResults();
      proposal?.cancel();
    },
  });

  const wait = (message: string) => {
    fill(dialog.body, el("p", { className: "wait", role: "status" }, message));
    fill(dialog.foot);
  };
  const stop = (reasons: readonly string[]) => {
    fill(dialog.body, reasonList(reasons));
    fill(
      dialog.foot,
      el(
        "button",
        { type: "button", className: "quiet", onclick: () => dialog.close() },
        "閉じる",
      ),
    );
  };

  const prepare = async () => {
    wait("最新の状態に揃えて、記事を確かめています");
    let preparation: Preparation;
    try {
      const reason = await options.getReady();
      if (!dialog.isOpen) return;
      preparation =
        reason === null
          ? await desk.prepare(slug, kind)
          : { ok: false, reasons: [reason] };
    } catch (error) {
      console.error(error);
      preparation = {
        ok: false,
        reasons: ["確かめられませんでした。もう一度押してください。"],
      };
    }
    if (!preparation.ok) {
      if (dialog.isOpen) stop(preparation.reasons);
      return;
    }
    proposal = preparation.proposal;
    if (dialog.isOpen) review(proposal, proposal.checked);
    else proposal.cancel();
  };

  const review = (proposal: Proposal, checked: Checked) => {
    const { title, tags, zenn } = readFields(splitForScreen(checked.text).head);
    const places = [
      "サイト",
      "Nostr",
      ...(zenn && isZennTarget(tags) ? ["Zenn"] : []),
    ];
    const changes =
      kind === "update" ? lineChanges(checked.publicText, checked.text) : [];
    fill(
      dialog.body,
      el("p", { className: "review-title" }, title || slug),
      kind === "withdraw"
        ? el(
            "p",
            {},
            "サイト、Nostr、Zenn から消えて、下書きに戻ります。原稿は残ります。",
          )
        : el(
            "dl",
            { className: "review" },
            el("dt", {}, "種類"),
            el("dd", {}, tags.join("、")),
            el("dt", {}, "場所"),
            el("dd", {}, places.join("、")),
            el("dt", {}, "URL"),
            el("dd", { className: "address" }, articleUrl(checked.slug)),
          ),
      kind !== "withdraw" &&
        isZennTarget(tags) &&
        toggle("Zenn にも出す", zenn, (on) => {
          options.onZenn(on);
          // Zenn has rules of its own, so the article is checked again.
          review(proposal, proposal.recheck());
          dialog.body.querySelector<HTMLElement>("[role=switch]")?.focus();
        }),
      checked.problems.length > 0 && reasonList(checked.problems),
      changes.length > 0 &&
        el(
          "div",
          {
            className: "changes",
            role: "group",
            "aria-label": "変わる行",
            tabIndex: 0,
          },
          ...changes.map((line) =>
            el("p", { className: `change ${line.kind}` }, line.text),
          ),
        ),
      checked.notes.length > 0 &&
        el(
          "ul",
          { className: "notes" },
          ...checked.notes.map((note) => el("li", {}, note)),
        ),
    );
    fill(
      dialog.foot,
      el(
        "button",
        { type: "button", className: "quiet", onclick: () => dialog.close() },
        "やめる",
      ),
      el(
        "button",
        {
          type: "button",
          className: kind === "withdraw" ? "danger" : "primary",
          disabled: checked.problems.length > 0,
          onclick: () => void send(proposal),
        },
        TITLES[kind],
      ),
    );
  };

  const send = async (proposal: Proposal) => {
    wait("送っています");
    let reasons: string[] | null;
    let sentSlug = slug;
    try {
      const outcome = await proposal.confirm();
      reasons = reasonsOf(outcome);
      if (outcome.state === "sent") sentSlug = outcome.renamedTo ?? slug;
    } catch (error) {
      console.error(error);
      reasons = [
        "送れたかどうか分かりません。設定の「最後の公開」を見てください。",
      ];
    }
    if (reasons === null) {
      if (dialog.isOpen) showSent(sentSlug);
    } else if (dialog.isOpen) {
      stop(reasons);
    } else {
      // Without this, the author would take the article for published.
      options.onMessage(`${TITLES[kind]}: ${reasons.join("")}`);
    }
  };

  const showSent = (sentSlug: string) => {
    const results = el("div", {});
    const url = articleUrl(sentSlug);
    const address = el("p", { className: "address" });
    fill(
      dialog.body,
      el("p", {}, SENT[kind], "閉じても進みます。"),
      results,
      kind !== "withdraw" && address,
    );
    endResults = showResults(results, desk, (places) => {
      const site = places.find(({ place }) => place === "site");
      // Until then, the page is not there or is the old one.
      fill(
        address,
        site?.state === "done"
          ? el("a", { href: url, target: "_blank", rel: "noopener" }, url)
          : url,
      );
    });
    fill(
      dialog.foot,
      el(
        "button",
        { type: "button", className: "quiet", onclick: () => dialog.close() },
        "閉じる",
      ),
    );
  };

  void prepare();
  return dialog;
}

/** Why the button did not take effect, or `null` when it did. */
function reasonsOf(outcome: Outcome): string[] | null {
  switch (outcome.state) {
    case "sent":
      return null;
    case "stopped":
      return outcome.reasons;
    case "checking":
      return [
        "GitHub から返事がありませんでした。次につながったときに、出たかどうかを確かめます。",
      ];
  }
}
