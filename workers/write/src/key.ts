/** The key of this device for GitHub, and the repository that it opens. */

import { openGitHub } from "./sync/github";
import type { Clock, GitHubFailure } from "./sync/ports";

export type Connection = { repository: string; token: string };

const DEFAULT_REPOSITORY = "neverclear86/lina-articles";
const REPOSITORY_KEY = "write:repository";
const TOKEN_KEY = "write:key";

export function savedRepository(): string {
  return localStorage.getItem(REPOSITORY_KEY) ?? DEFAULT_REPOSITORY;
}

/** The key that was saved on this device, or `null` before the first setup. */
export function savedConnection(): Connection | null {
  const token = localStorage.getItem(TOKEN_KEY);
  return token === null ? null : { repository: savedRepository(), token };
}

export function saveConnection({ repository, token }: Connection): void {
  localStorage.setItem(REPOSITORY_KEY, repository);
  localStorage.setItem(TOKEN_KEY, token);
}

/** What is wrong with a key that could not even read the repository. */
function readingProblem(repository: string, failure: GitHubFailure): string {
  switch (failure.kind) {
    case "unreachable":
      return "GitHub につながりませんでした。電波のある所で、もう一度押してください。";
    case "key":
      return "鍵が違います。GitHub で作った鍵を、もう一度写してください。";
    case "limit":
      return "GitHub が混んでいます。少し待って、もう一度押してください。";
    case "repository":
      return `${repository} が見えません。鍵を作るときに Only select repositories で選んだリポジトリを確かめてください。`;
    case "permission":
      return "鍵の権限が足りません。Contents を Read and write にしてください。";
    default:
      return `${repository} に main ブランチがありません。先にリポジトリの準備をしてください。`;
  }
}

/**
 * Tries everything that the page does with a key: reading the articles, uploading, and reading the
 * results of a publishing. The small file that it uploads is in no commit, so GitHub drops it.
 *
 * @returns What has to be put right. The key works when there is nothing.
 */
export async function tryConnection(
  { repository, token }: Connection,
  clock: Pick<Clock, "now" | "after">,
): Promise<string[]> {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) {
    return ["リポジトリは、持ち主/名前 の形で書いてください。"];
  }
  // A header takes no other characters, and `fetch` would report it like a missing network.
  if (!/^[\x21-\x7e]+$/.test(token)) {
    return ["鍵に使えない文字が入っています。もう一度写してください。"];
  }
  const github = openGitHub({ repository, token, clock });
  const main = await github.readMain();
  if (!main.ok) return [readingProblem(repository, main.failure)];
  const commit = await github.readCommit(main.value);
  if (!commit.ok) return [readingProblem(repository, commit.failure)];
  const [uploaded, statuses] = await Promise.all([
    github.createBlob(new TextEncoder().encode("write.ikili.pro\n")),
    github.readStatuses(main.value),
  ]);
  const problems: string[] = [];
  const check = (failure: GitHubFailure, permission: string) => {
    const isRefused = ["permission", "missing", "repository"].includes(
      failure.kind,
    );
    problems.push(isRefused ? permission : readingProblem(repository, failure));
  };
  if (!uploaded.ok) {
    check(
      uploaded.failure,
      "書き込めません。Contents を Read and write にしてください。",
    );
  }
  if (!statuses.ok) {
    check(
      statuses.failure,
      "公開の結果を読めません。Commit statuses を Read-only にしてください。",
    );
  }
  return [...new Set(problems)];
}
