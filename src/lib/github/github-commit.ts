import { asSha, gitApiUrl, requestGitHub } from "./github-request";

/** One file that {@link commitFiles} writes: its path in the repository and its whole text. */
export type CommitFile = { path: string; content: string };

/** Result of {@link getBranchHead}. `message` explains a failure for the log. */
export type BranchHeadResult =
  { ok: true; sha: string } | { ok: false; message: string };

/**
 * Result of {@link commitFiles}. `commit` is the SHA of the new commit, or `null` when the
 * files already had this content and no commit was made.
 * `conflict` means that the branch moved after the parent; `upstream_error` is any other
 * failure of GitHub.
 */
export type CommitFilesResult =
  | { ok: true; commit: string | null }
  | { ok: false; code: "conflict" | "upstream_error"; message: string };

/**
 * Reads the commit SHA that `refs/heads/{branch}` of a repository points to, through the Git
 * database API of GitHub. A caller that reads other files at this SHA passes it to
 * {@link commitFiles} as `parent`, so that the commit is made on top of what it read.
 *
 * - When GitHub cannot be reached or answers a non-2xx status (404 included), it fails.
 * - When the answer has no `object.sha` of 40 lowercase hexadecimal digits, it fails.
 *
 * @param options.token GitHub token sent as `Authorization: Bearer <token>`.
 * @param options.repo Repository to read, as `owner/name`. It is put into the URL as it is, so
 *   a caller passes a constant of its own.
 * @param options.branch Branch to read, without `refs/heads/`. It is put into the URL as it is,
 *   so a caller passes a constant of its own.
 * @param fetchImpl The `fetch` to call. Tests pass a stub so that they never reach the network.
 * @returns The SHA, or a failure with a message. It never throws.
 */
export async function getBranchHead(
  { token, repo, branch }: { token: string; repo: string; branch: string },
  fetchImpl: typeof fetch = fetch,
): Promise<BranchHeadResult> {
  const what = `reading refs/heads/${branch}`;
  const res = await requestGitHub(
    fetchImpl,
    `${gitApiUrl(repo)}/ref/heads/${branch}`,
    token,
    what,
  );
  if (!res.ok) {
    return { ok: false, message: res.message };
  }
  const sha = asSha(
    (res.body as { object?: { sha?: unknown } } | null)?.object?.sha,
  );
  if (sha === null) {
    return {
      ok: false,
      message: `GitHub answered an unexpected body when ${what}.`,
    };
  }
  return { ok: true, sha };
}

/**
 * Writes files on `{branch}` of a repository in one commit, through the Git
 * database API of GitHub. It sends at most 4 requests, in this order:
 *
 * 1. `GET git/commits/{parent}` for the tree of the parent.
 * 2. `POST git/trees` with that tree as `base_tree` and each file as a blob entry of mode
 *    `100644` with its `content`. Files of the parent that are not given stay as they are.
 * 3. `POST git/commits` with `message`, the new tree and the parent.
 * 4. `PATCH git/refs/heads/{branch}` with the new commit and `force: false`.
 *
 * - When there is no file to write, it sends no request 2 and makes no commit.
 * - When the new tree is the tree of the parent, it stops after request 2 and makes no commit.
 * - When request 4 is answered 422, GitHub refused an update that is not a fast forward:
 *   the branch has moved after the parent, and it fails with `conflict`. The new commit is
 *   left unreferenced.
 * - When GitHub cannot be reached, answers another non-2xx status (a 422 of requests 1 to 3
 *   included), or answers one of them without the SHA it needs, it fails with
 *   `upstream_error`.
 *
 * @param options.token GitHub token sent as `Authorization: Bearer <token>`. It needs write
 *   access to the contents of the repository.
 * @param options.repo Repository to write to, as `owner/name`. It is put into the URL as it is,
 *   so a caller passes a constant of its own.
 * @param options.branch Branch to write to, without `refs/heads/`. It is put into the URL as it
 *   is, so a caller passes a constant of its own.
 * @param options.message Commit message.
 * @param options.files Files to write. A path that the parent already has is replaced.
 * @param options.parent Commit SHA to commit on, as {@link getBranchHead} returned it.
 * @param fetchImpl The `fetch` to call. Tests pass a stub so that they never reach the network.
 * @returns The SHA of the new commit, `null` when no commit was made, or a failure with its
 *   code and message. It never throws.
 */
export async function commitFiles(
  {
    token,
    repo,
    branch,
    message,
    files,
    parent,
  }: {
    token: string;
    repo: string;
    branch: string;
    message: string;
    files: CommitFile[];
    parent: string;
  },
  fetchImpl: typeof fetch = fetch,
): Promise<CommitFilesResult> {
  const base = gitApiUrl(repo);
  const upstream = (text: string) =>
    ({ ok: false, code: "upstream_error", message: text }) as const;
  const unexpected = (what: string) =>
    upstream(`GitHub answered an unexpected body when ${what}.`);

  let what = `reading commit ${parent}`;
  const parentCommit = await requestGitHub(
    fetchImpl,
    `${base}/commits/${parent}`,
    token,
    what,
  );
  if (!parentCommit.ok) {
    return upstream(parentCommit.message);
  }
  const parentTree = asSha(
    (parentCommit.body as { tree?: { sha?: unknown } } | null)?.tree?.sha,
  );
  if (parentTree === null) {
    return unexpected(what);
  }

  const entries = files.map(({ path, content }) => ({
    path,
    mode: "100644",
    type: "blob",
    content,
  }));
  if (entries.length === 0) {
    return { ok: true, commit: null };
  }

  what = "creating a tree";
  const created = await requestGitHub(fetchImpl, `${base}/trees`, token, what, {
    method: "POST",
    payload: { base_tree: parentTree, tree: entries },
  });
  if (!created.ok) {
    return upstream(created.message);
  }
  const tree = asSha((created.body as { sha?: unknown } | null)?.sha);
  if (tree === null) {
    return unexpected(what);
  }
  if (tree === parentTree) {
    return { ok: true, commit: null };
  }

  what = "creating a commit";
  const commit = await requestGitHub(
    fetchImpl,
    `${base}/commits`,
    token,
    what,
    { method: "POST", payload: { message, tree, parents: [parent] } },
  );
  if (!commit.ok) {
    return upstream(commit.message);
  }
  const sha = asSha((commit.body as { sha?: unknown } | null)?.sha);
  if (sha === null) {
    return unexpected(what);
  }

  what = `updating refs/heads/${branch}`;
  const updated = await requestGitHub(
    fetchImpl,
    `${base}/refs/heads/${branch}`,
    token,
    what,
    { method: "PATCH", payload: { sha, force: false } },
  );
  if (!updated.ok) {
    if (updated.status === 422) {
      return {
        ok: false,
        code: "conflict",
        message: `refs/heads/${branch} on GitHub is no longer ${parent}; another commit moved it.`,
      };
    }
    return upstream(updated.message);
  }
  return { ok: true, commit: sha };
}
