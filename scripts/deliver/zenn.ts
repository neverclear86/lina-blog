/** Reading zenn-contents and writing the changes of `zenn-plan.ts` to it in one commit. */
import { createHash } from "node:crypto";
import { commitFiles, getBranchHead } from "../../src/lib/github/github-commit";
import { readBlobText, readTreeFiles } from "../../src/lib/github/github-read";
import { describe, type Report } from "./report";
import { type ZennFile, type ZennPlan, zennSlug } from "./zenn-plan";

const REPO = "neverclear86/zenn-contents";
const BRANCH = "master";

/** How many files are read at once. */
const READS_AT_ONCE = 8;

/** Time limit of one request to GitHub in milliseconds. */
const REQUEST_TIMEOUT_MS = 30_000;

/** Calls `fetch` with a time limit; the default way to reach GitHub. */
export const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

/** The SHA that git gives a file with this text. */
function blobSha(text: string): string {
  const bytes = Buffer.from(text, "utf8");
  return createHash("sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");
}

/**
 * Reads the article files of zenn-contents: the branch, the tree once, and the content of the
 * files that are not already as they should be.
 *
 * @param token GitHub token that can read and write zenn-contents.
 * @param texts The texts that the files should have, by slug. A file that has the SHA of its
 *   text is not read.
 * @param fetchImpl The `fetch` to call. Tests pass a stub.
 * @returns The commit that was read and its article files, or a failure. It never throws.
 */
export async function readZenn(
  token: string,
  texts: ReadonlyMap<string, string>,
  fetchImpl: typeof fetch = fetchWithTimeout,
): Promise<
  | { ok: true; commit: string; files: ZennFile[] }
  | { ok: false; message: string }
> {
  const source = { token, repo: REPO };
  const head = await getBranchHead({ ...source, branch: BRANCH }, fetchImpl);
  if (!head.ok) return head;
  const tree = await readTreeFiles({ ...source, commit: head.sha }, fetchImpl);
  if (!tree.ok) return tree;

  const files: ZennFile[] = [];
  const toRead: { slug: string; sha: string }[] = [];
  for (const { path, sha } of tree.files) {
    const slug = zennSlug(path);
    if (slug === undefined) continue;
    const text = texts.get(slug);
    if (text !== undefined && blobSha(text) === sha) files.push({ slug, text });
    else toRead.push({ slug, sha });
  }
  for (let i = 0; i < toRead.length; i += READS_AT_ONCE) {
    const read = await Promise.all(
      toRead.slice(i, i + READS_AT_ONCE).map(async ({ slug, sha }) => ({
        slug,
        blob: await readBlobText({ ...source, sha }, fetchImpl),
      })),
    );
    for (const { slug, blob } of read) {
      if (!blob.ok) return blob;
      files.push({ slug, text: blob.text });
    }
  }
  return { ok: true, commit: head.sha, files };
}

/**
 * Writes the changes of a plan to zenn-contents in one commit, on top of the commit that was
 * read. When the branch has moved since, nothing is written, and the next run does it.
 *
 * @param options.token GitHub token that can read and write zenn-contents.
 * @param options.commit The commit that `plan` was made from.
 * @param options.failed The articles that cannot be converted to the syntax of Zenn.
 * @param options.log Takes a line for the person who reads the log.
 * @param fetchImpl The `fetch` to call. Tests pass a stub.
 * @returns The result. It never throws.
 */
export async function deliverZenn(
  options: {
    token: string;
    commit: string;
    plan: ZennPlan;
    failed: readonly string[];
    log: (line: string) => void;
  },
  fetchImpl: typeof fetch = fetchWithTimeout,
): Promise<Report> {
  const { token, commit, plan, failed, log } = options;
  const problems = [
    { label: "Zenn の書き方に変えられない記事", items: failed },
    { label: "手で書いた記事と slug が重なった記事", items: plan.collided },
    { label: "published の行が無く取り下げられない", items: plan.unreadable },
  ];
  const ok = problems.every(({ items }) => items.length === 0);
  if (plan.files.length === 0) {
    const nothing = ok ? ["変わりはありません"] : [];
    return { ok, description: describe([...problems, ...nothing]) };
  }
  const changes = [
    ...plan.copied.map((slug) => `- ${slug}: 転載`),
    ...plan.withdrawn.map((slug) => `- ${slug}: 非公開`),
  ];
  const written = await commitFiles(
    {
      token,
      repo: REPO,
      branch: BRANCH,
      parent: commit,
      message: `content: ikili.pro の公開中の記事に合わせる\n\n${changes.join("\n")}\n`,
      files: plan.files,
    },
    fetchImpl,
  );
  if (!written.ok) {
    log(written.message);
    const reason =
      written.code === "conflict"
        ? "ほかの変更と重なり、Zenn に送れませんでした"
        : "GitHub に書けず、Zenn に送れませんでした";
    return { ok: false, description: describe([reason, ...problems]) };
  }
  for (const change of changes) log(change);
  return {
    ok,
    description: describe([
      ...problems,
      `Zenn に送りました（転載 ${plan.copied.length}、非公開 ${plan.withdrawn.length}）`,
    ]),
  };
}
