/**
 * The guard against withdrawing everything by mistake: only an article that was once in the
 * history of the article repository may be withdrawn. A repository that was made again has no
 * history, so nothing is withdrawn for it.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const ARTICLE_PATH = /^articles\/([^/]+)\/index\.md$/;

const MAX_OUTPUT_BYTES = 256 * 1024 * 1024;

/**
 * Lists the slugs of every article that was ever in the history of `HEAD` of a clone.
 *
 * Renames are not detected: that reads the content of files, which a clone made with
 * `--filter=blob:none` does not have. An article under its old name is listed by the commit that
 * removed that name. `--full-history` and `-m` keep a commit that a merge made irrelevant and
 * what a merge itself changed.
 *
 * @param clone Path of the clone. It is only read.
 * @returns The slugs, or a failure when `git` cannot run or exits with an error. A failure must
 *   not be taken for an empty history.
 */
export async function readHistorySlugs(
  clone: string,
): Promise<{ ok: true; slugs: Set<string> } | { ok: false }> {
  try {
    const { stdout } = await promisify(execFile)(
      "git",
      [
        "-C",
        clone,
        "log",
        "--no-renames",
        "--full-history",
        "-m",
        "-z",
        "--format=",
        "--name-only",
        "--",
        "articles/",
      ],
      { maxBuffer: MAX_OUTPUT_BYTES },
    );
    const slugs = new Set<string>();
    for (const path of stdout.split("\0")) {
      const slug = ARTICLE_PATH.exec(path)?.[1];
      if (slug !== undefined) slugs.add(slug);
    }
    return { ok: true, slugs };
  } catch {
    return { ok: false };
  }
}

/** Text of the file that `check` writes and `run` reads: one slug on each line. */
export function formatKnownSlugs(slugs: ReadonlySet<string>): string {
  return [...slugs]
    .sort()
    .map((slug) => `${slug}\n`)
    .join("");
}

/** Reads the text of {@link formatKnownSlugs}. */
export function parseKnownSlugs(text: string): Set<string> {
  return new Set(text.split("\n").filter((line) => line !== ""));
}

/**
 * Finds the articles that would be withdrawn although they were never in the repository.
 *
 * @param withdrawn The slugs that Nostr and Zenn would withdraw.
 * @param known The slugs of the history.
 * @returns The slugs that are not in `known`, each once, in order. Withdraw nothing when there
 *   is any.
 */
export function unknownWithdrawals(
  withdrawn: Iterable<string>,
  known: ReadonlySet<string>,
): string[] {
  return [...new Set(withdrawn)].filter((slug) => !known.has(slug)).sort();
}
