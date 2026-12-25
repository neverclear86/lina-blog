import { asSha, gitApiUrl, requestGitHub } from "./github-request";

/** A regular file in the tree of a commit: its path from the root and the SHA of its blob. */
export type TreeFile = { path: string; sha: string };

/** Which repository to read, and with which token. */
type Source = { token: string; apiUrl?: string; repo: string };

/** A failure. `message` never holds the token or the content of a file. */
type Failure = { ok: false; message: string };

function unexpected(what: string): Failure {
  return {
    ok: false,
    message: `GitHub answered an unexpected body when ${what}.`,
  };
}

/**
 * Lists the regular files of a commit through the Git database API of GitHub, with two requests:
 * `GET git/commits/{commit}` for its tree, and `GET git/trees/{tree}?recursive=1`. Symbolic
 * links and submodules are left out.
 *
 * @param options.commit SHA of the commit, as `getMainHead` returned it.
 * @param fetchImpl The `fetch` to call. Tests pass a stub.
 * @returns The files, or a failure, also when GitHub cut the list (`truncated`). It never throws.
 */
export async function readTreeFiles(
  { token, apiUrl, repo, commit }: Source & { commit: string },
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true; files: TreeFile[] } | Failure> {
  const base = gitApiUrl(apiUrl, repo);
  let what = `reading commit ${commit}`;
  const read = await requestGitHub(
    fetchImpl,
    `${base}/commits/${commit}`,
    token,
    what,
  );
  if (!read.ok) return { ok: false, message: read.message };
  const tree = asSha(
    (read.body as { tree?: { sha?: unknown } } | null)?.tree?.sha,
  );
  if (tree === null) return unexpected(what);

  what = `reading tree ${tree}`;
  const listed = await requestGitHub(
    fetchImpl,
    `${base}/trees/${tree}?recursive=1`,
    token,
    what,
  );
  if (!listed.ok) return { ok: false, message: listed.message };
  const body = listed.body as { tree?: unknown; truncated?: unknown } | null;
  if (!Array.isArray(body?.tree) || body.truncated !== false) {
    return unexpected(what);
  }
  const files: TreeFile[] = [];
  for (const entry of body.tree as Record<string, unknown>[]) {
    if (entry?.mode !== "100644" && entry?.mode !== "100755") continue;
    const sha = asSha(entry.sha);
    if (typeof entry.path !== "string" || sha === null) return unexpected(what);
    files.push({ path: entry.path, sha });
  }
  return { ok: true, files };
}

/**
 * Reads the text of a blob with `GET git/blobs/{sha}`.
 *
 * @param options.sha SHA of the blob, from {@link readTreeFiles}.
 * @param fetchImpl The `fetch` to call. Tests pass a stub.
 * @returns The content read as UTF-8, or a failure. It never throws.
 */
export async function readBlobText(
  { token, apiUrl, repo, sha }: Source & { sha: string },
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true; text: string } | Failure> {
  const what = `reading blob ${sha}`;
  const read = await requestGitHub(
    fetchImpl,
    `${gitApiUrl(apiUrl, repo)}/blobs/${sha}`,
    token,
    what,
  );
  if (!read.ok) return { ok: false, message: read.message };
  const body = read.body as { content?: unknown; encoding?: unknown } | null;
  if (typeof body?.content !== "string" || body.encoding !== "base64") {
    return unexpected(what);
  }
  // GitHub breaks the base64 into lines, which `atob` skips.
  let binary: string;
  try {
    binary = atob(body.content);
  } catch {
    return unexpected(what);
  }
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return {
    ok: true,
    text: new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes),
  };
}
