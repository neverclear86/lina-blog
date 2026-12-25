/** What the author is told when something did not work. */

import type { GitHubFailure } from "./sync/ports";
import type { Problem } from "./sync/problem";
import type { ReleaseStop } from "./sync/publish";
import type { SyncResult } from "./sync/sync";
import type { Refused } from "./sync/writer";
import type { Trouble } from "./ui/desk";

const AGAIN = "もう一度押してください。";

function gitHubTrouble(failure: GitHubFailure): Trouble {
  switch (failure.kind) {
    case "unreachable":
      return { kind: "offline" };
    case "limit":
      return { kind: "limit", until: new Date(failure.until) };
    case "key":
    case "permission":
    case "repository":
      return { kind: failure.kind };
    case "missing":
      return { kind: "other", message: "あるはずのものが GitHub にありません" };
    case "refused":
      return { kind: "other", message: failure.message };
    case "other": {
      const status = failure.status === null ? "" : `${failure.status} `;
      return { kind: "other", message: `${status}${failure.message}`.trim() };
    }
  }
}

/** The lasting trouble that a sync ended with, or `null` when all is well. */
export function syncTrouble(result: SyncResult | null): Trouble | null {
  if (result === null) return null;
  if (result.kind === "recreated") return { kind: "rebuilt" };
  // The storage tells of its own trouble. `later` is tried again by itself.
  if (result.kind !== "failed" || result.problem.from === "storage") {
    return null;
  }
  return gitHubTrouble(result.problem.failure);
}

/** Why something that needs GitHub or the storage was not done. */
export function problemText(problem: Problem): string {
  if (problem.from === "storage") {
    return {
      not_owner: "別の画面で開いているので、こちらでは何もしていません。",
      full: "端末の空きが無いので、保存できませんでした。",
      broken: "このブラウザに保存できませんでした。",
    }[problem.failure];
  }
  const trouble = gitHubTrouble(problem.failure);
  switch (trouble.kind) {
    case "offline":
      return `GitHub につながりませんでした。電波のある所で、${AGAIN}`;
    case "key":
      return "GitHub の鍵が使えません。設定で鍵を替えてください。";
    case "permission":
      return "GitHub の鍵の権限が足りません。設定で鍵を替えてください。";
    case "repository":
      return "原稿のリポジトリが見えません。設定で鍵を替えてください。";
    case "limit":
      return `GitHub が混んでいます。少し待って、${AGAIN}`;
    default: {
      const detail = "message" in trouble ? `（${trouble.message}）` : "";
      return `GitHub から思わぬ返事がありました${detail}。${AGAIN}`;
    }
  }
}

/** Why a button did nothing. */
export function stopReasons(stop: ReleaseStop | { reason: "busy" }): string[] {
  switch (stop.reason) {
    case "problems":
      return stop.view.problems.map((problem) => problem.message);
    case "failed":
      return [problemText(stop.problem)];
    case "not_synced":
      if (stop.sync.kind === "failed") return [problemText(stop.sync.problem)];
      return stop.sync.kind === "recreated"
        ? [
            "リポジトリが作り直されています。どちらの原稿に合わせるかを、先に選んでください。",
          ]
        : [
            `ほかの変更が続いていて、揃えられませんでした。少し待って、${AGAIN}`,
          ];
    case "no_article":
    case "closed":
      return [`記事が替わったので、止めました。${AGAIN}`];
    case "copied":
      return [
        "同じ所がほかの端末でも直されていたので、こちらは控えになりました。見比べて、残すほうを公開してください。",
      ];
    case "deleted":
      return ["この記事は、ほかの端末で消されました。"];
    case "composing":
      return [`変換の途中で、揃えられませんでした。確定してから、${AGAIN}`];
    case "turned":
      return [
        stop.published
          ? `この記事は、ほかの端末で公開されました。中身を確かめてから、${AGAIN}`
          : `この記事は、ほかの端末で取り下げられました。中身を確かめてから、${AGAIN}`,
      ];
    case "unreadable":
      return [
        `GitHub にある版が、文章として読めません。PC で直してから、${AGAIN}`,
      ];
    case "image_missing":
      return stop.names.map(
        (name) => `画像 ${name} が見つかりません。入れ直してください。`,
      );
    case "moved":
      return [
        `確かめている間に、ほかの所で変更がありました。中身を確かめてから、${AGAIN}`,
      ];
    case "busy":
      return [`前のボタンの作業が終わっていません。少し待って、${AGAIN}`];
  }
}

/** Why an article could not be removed or taken back. */
export function refusedText(reason: Refused["reason"]): string {
  switch (reason) {
    case "not_owner":
    case "full":
    case "broken":
      return problemText({ from: "storage", failure: reason });
    case "gone":
      return "この記事は、もうありません。";
    case "published":
      return "公開中の記事は消せません。先に取り下げてください。";
    case "not_published":
      return "この記事は、もう公開中ではありません。";
    case "checking":
      return "前のボタンの結果を確かめているので、まだできません。";
    case "busy":
      return "公開の確認を閉じてから、もう一度押してください。";
    case "composing":
      return "変換を確定してから、もう一度押してください。";
    case "changed":
      return "その間に、記事の中身が変わりました。見直してから、もう一度押してください。";
  }
}
