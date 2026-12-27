/** Reading `main` with the articles in it, and making the commits that follow it. */

import type { ArticleFileKind } from "../../../../src/lib/article/article-check";
import { listImageNames } from "../../../../src/lib/article/article-syntax";
import { detectImageKind } from "../../../../src/lib/article/image-kind";
import { type FoundImage, findImage, IMAGE_FILE, kindOfName } from "./images";
import type { Write } from "./plan";
import type {
  GitHub,
  GitHubFailure,
  GitHubResult,
  ImageIndex,
  Store,
  StoredArticle,
  TreeChange,
  TreeFile,
} from "./ports";
import { answered, Interrupted, type Problem, stored } from "./problem";

/** How many blobs are read or written at the same time. GitHub slows down those who ask more. */
const PARALLEL = 4;

const ARTICLE_FILE = /^articles\/([^/]+)\/([^/]+)$/;
const INDEX = "index.md";

/** A commit of `main` with its articles. */
export type Remote = {
  commit: string;
  /** The SHA of its tree. */
  tree: string;
  /** Every file in it. */
  files: TreeFile[];
  /** The files in the directory of each article, by slug and name. */
  directories: Map<string, Map<string, { sha: string; regular: boolean }>>;
  /** The texts as they are, by slug. */
  texts: Map<string, string>;
  /** The slugs whose `index.md` is not a regular file in UTF-8. */
  unreadable: Set<string>;
};

const under = ({ files }: Remote, slug: string) =>
  files.filter(({ path }) => path.startsWith(`articles/${slug}/`));

/**
 * Whether the directory of an article can get another name: nothing has that name yet, and it has
 * only regular files, which a commit from here can write.
 */
export function canRename(remote: Remote, from: string, to: string): boolean {
  return (
    under(remote, to).length === 0 &&
    under(remote, from).every(({ regular }) => regular)
  );
}

/** The outcome of {@link Repository.loadImage}. */
export type LoadedImage =
  { image: Blob; problem: null } | { image: null; problem: Problem };

/**
 * `owner` is the number under which the work was started, for the writes to the storage.
 */
export type Repository = {
  /** Reads the articles of a commit. @throws {Interrupted} */
  read(owner: string, commit: string): Promise<Remote>;
  /**
   * Makes the commits after `remote`, one for each article, with the images that the texts use and
   * the directory of the article does not have. An image that cannot be found is left out: the text
   * is worth sending without it. An article that gets another slug takes all its files along.
   *
   * @param message Makes the message from the slug.
   * @returns The last commit, and the names of the images that were left out.
   * @throws {Interrupted}
   */
  commit(
    owner: string,
    remote: Remote,
    writes: readonly Write[],
    message: (slug: string) => string,
  ): Promise<{ commit: string; missing: string[] }>;
  /** Makes a commit after `remote` that changes nothing. @throws {Interrupted} */
  commitNothing(remote: Remote, message: string): Promise<string>;
  /**
   * The files that the directory of an article has or will get, by name, for the check before it is
   * published. @throws {Interrupted}
   */
  filesFor(
    owner: string,
    remote: Remote,
    write: Write,
  ): Promise<ReadonlyMap<string, ArticleFileKind>>;
  /** Loads an image of an article, from the device if it is there. */
  loadImage(owner: string, slug: string, name: string): Promise<LoadedImage>;
};

/** Does `work` for each item, a few at a time. After a failure, no more are started. */
async function inParallel<T, R>(
  items: readonly T[],
  work: (item: T) => Promise<GitHubResult<R>>,
): Promise<{ done: Map<T, R>; failure: GitHubFailure | null }> {
  const done = new Map<T, R>();
  let failure: GitHubFailure | null = null;
  const waiting = [...items];
  const worker = async () => {
    while (failure === null) {
      const item = waiting.shift();
      if (item === undefined) return;
      const result = await work(item);
      if (result.ok) done.set(item, result.value);
      else failure = result.failure;
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return { done, failure };
}

function toBlob(bytes: Uint8Array): Blob {
  const kind = detectImageKind(bytes);
  const type = kind === "other" ? "application/octet-stream" : `image/${kind}`;
  return new Blob([new Uint8Array(bytes)], { type });
}

/**
 * Makes the {@link Repository} of a screen.
 *
 * @param options.articles Gives the articles of the device, to find what a copy was made from.
 */
export function createRepository(options: {
  github: GitHub;
  store: Store;
  articles: () => ReadonlyMap<string, StoredArticle>;
}): Repository {
  const { github, store, articles } = options;
  /** The commit read last. A commit never changes, so it is right as long as it is asked for. */
  let latest: Remote | null = null;
  let texts: Map<string, string | null> | null = null;
  const loading = new Map<string, Promise<LoadedImage>>();
  /** The images for which the device had no room, so that they are not loaded twice. */
  const unstored = new Map<string, Blob>();

  /** An article with what it is a copy of, the nearest first. */
  function lineage(slug: string, copyOf?: string | null): string[] {
    const slugs = [slug];
    let next = copyOf ?? articles().get(slug)?.copyOf ?? null;
    while (next !== null && !slugs.includes(next)) {
      slugs.push(next);
      next = articles().get(next)?.copyOf ?? null;
    }
    return slugs;
  }

  /** Reads the texts of blobs, those that the device has seen from its storage. */
  async function readTexts(
    owner: string,
    blobs: readonly string[],
  ): Promise<ReadonlyMap<string, string | null>> {
    const known = texts ?? stored(await store.readTexts());
    texts = known;
    const asked = [...new Set(blobs)].filter((blob) => !known.has(blob));
    const { done, failure } = await inParallel(asked, github.readText);
    if (done.size > 0) {
      // Also when one has failed, so that the first sync of a device gets further each time.
      stored(await store.writeTexts(owner, done, new Set(blobs)));
      for (const [blob, text] of done) known.set(blob, text);
    }
    if (failure !== null) throw new Interrupted({ from: "github", failure });
    for (const blob of known.keys()) {
      if (!blobs.includes(blob)) known.delete(blob);
    }
    return known;
  }

  async function read(owner: string, commit: string): Promise<Remote> {
    if (latest?.commit === commit) return latest;
    const { tree } = answered(await github.readCommit(commit));
    const files = answered(await github.readTree(tree));

    const directories: Remote["directories"] = new Map();
    for (const { path, sha, regular } of files) {
      const [, slug, name] = ARTICLE_FILE.exec(path) ?? [];
      if (slug === undefined || name === undefined) continue;
      const directory = directories.get(slug) ?? new Map();
      directories.set(slug, directory.set(name, { sha, regular }));
    }

    const images = new Map<string, Map<string, string>>();
    const blobs = new Map<string, string>();
    const unreadable = new Set<string>();
    for (const [slug, directory] of directories) {
      const names = new Map<string, string>();
      for (const [name, { sha, regular }] of directory) {
        if (name === INDEX) {
          if (regular) blobs.set(slug, sha);
          else unreadable.add(slug);
        } else if (regular) {
          names.set(name, sha);
        }
      }
      if (names.size > 0) images.set(slug, names);
    }
    stored(await store.writeFiles(owner, images));

    const read = await readTexts(owner, [...blobs.values()]);
    const found = new Map<string, string>();
    for (const [slug, blob] of blobs) {
      const text = read.get(blob) ?? null;
      if (text === null) unreadable.add(slug);
      else found.set(slug, text);
    }
    latest = { commit, tree, files, directories, texts: found, unreadable };
    return latest;
  }

  /** Gives the SHA of an image, uploading it when GitHub does not have it. */
  async function upload(
    owner: string,
    { key, sha }: FoundImage,
    again: boolean,
  ): Promise<string | null> {
    if (sha !== null && !again) return sha;
    let bytes: Uint8Array | null = null;
    for (const at of [key, sha]) {
      if (at !== null) bytes ??= stored(await store.readImageBytes(at));
    }
    if (bytes === null) {
      if (sha === null) return null;
      const there = await github.readBytes(sha);
      if (there.ok) return sha;
      if (there.failure.kind === "missing") return null;
      throw new Interrupted({ from: "github", failure: there.failure });
    }
    const uploaded = answered(await github.createBlob(bytes));
    if (key !== null && uploaded !== sha) {
      const image = { key, sha: uploaded, inMain: false };
      stored(await store.writeImage(owner, image, null));
    }
    return uploaded;
  }

  /** The entries of the tree for the images of a text, and the names of those not found. */
  async function imageChanges(
    owner: string,
    remote: Remote,
    { slug, text, copyOf, renamedFrom = slug }: Write,
    index: ImageIndex,
    again: boolean,
  ): Promise<{ changes: TreeChange[]; missing: string[] }> {
    const directory = remote.directories.get(renamedFrom);
    const names = listImageNames(text ?? "").filter(
      (name) => !directory?.has(name),
    );
    const slugs = lineage(renamedFrom, copyOf);
    const { done, failure } = await inParallel(names, async (name) => {
      const found = findImage(index, slugs, name);
      return { ok: true, value: found && (await upload(owner, found, again)) };
    });
    if (failure !== null) throw new Interrupted({ from: "github", failure });
    const changes: TreeChange[] = [];
    const missing: string[] = [];
    for (const name of names) {
      const sha = done.get(name) ?? null;
      if (sha === null) missing.push(name);
      else changes.push({ path: `articles/${slug}/${name}`, sha });
    }
    return { changes, missing };
  }

  async function writeTree(
    owner: string,
    remote: Remote,
    base: string,
    write: Write,
  ): Promise<{ tree: string; missing: string[] }> {
    const { slug, text, renamedFrom } = write;
    if (text === null) {
      const names = [...(remote.directories.get(slug)?.keys() ?? [])];
      const changes = names
        .filter((name) => name === INDEX || IMAGE_FILE.test(name))
        .map((name) => ({ path: `articles/${slug}/${name}`, sha: null }));
      return {
        tree: answered(await github.createTree(base, changes)),
        missing: [],
      };
    }
    const moves: TreeChange[] = [];
    for (const { path, sha } of renamedFrom ? under(remote, renamedFrom) : []) {
      const name = path.slice(`articles/${renamedFrom}/`.length);
      moves.push({ path, sha: null });
      if (name !== INDEX) moves.push({ path: `articles/${slug}/${name}`, sha });
    }
    const index = stored(await store.readImages());
    for (let again = false; ; again = true) {
      const images = await imageChanges(owner, remote, write, index, again);
      const { changes, missing } = images;
      const made = await github.createTree(base, [
        ...moves,
        { path: `articles/${slug}/${INDEX}`, text },
        ...changes,
      ]);
      // GitHub has dropped a blob that was uploaded but never got into a commit. The device still
      // has the image, so it is sent once more.
      const { ok } = made;
      const lost = !ok && /^(?:refused|missing)$/.test(made.failure.kind);
      if (lost && !again && changes.length > 0) continue;
      return { tree: answered(made), missing };
    }
  }

  async function fetchImage(owner: string, sha: string): Promise<LoadedImage> {
    const read = await github.readBytes(sha);
    if (!read.ok) {
      const problem: Problem = { from: "github", failure: read.failure };
      return { image: null, problem };
    }
    const image = toBlob(read.value);
    const record = { key: sha, sha, inMain: true };
    const kept = await store.writeImage(owner, record, read.value);
    if (!kept.ok) unstored.set(sha, image);
    return { image, problem: null };
  }

  async function loadImage(
    owner: string,
    slug: string,
    name: string,
  ): Promise<LoadedImage> {
    const missing: Problem = { from: "github", failure: { kind: "missing" } };
    try {
      const index = stored(await store.readImages());
      const found = findImage(index, lineage(slug), name);
      if (found === null) return { image: null, problem: missing };
      const { key, sha } = found;
      for (const at of [key, sha]) {
        const bytes = at && stored(await store.readImageBytes(at));
        if (bytes) return { image: toBlob(bytes), problem: null };
      }
      if (sha === null) return { image: null, problem: missing };
      const image = unstored.get(sha);
      if (image !== undefined) return { image, problem: null };
      const asked = loading.get(sha) ?? fetchImage(owner, sha);
      loading.set(sha, asked);
      return await asked.finally(() => loading.delete(sha));
    } catch (error) {
      if (!(error instanceof Interrupted)) throw error;
      return { image: null, problem: error.problem };
    }
  }

  return {
    read,

    async commit(owner, remote, writes, message) {
      let { commit, tree } = remote;
      const missing: string[] = [];
      for (const write of writes) {
        const made = await writeTree(owner, remote, tree, write);
        missing.push(...made.missing);
        tree = made.tree;
        commit = answered(
          await github.createCommit({
            message: message(write.slug),
            tree,
            parent: commit,
          }),
        );
      }
      return { commit, missing };
    },

    commitNothing: async ({ commit, tree }, message) =>
      answered(await github.createCommit({ message, tree, parent: commit })),

    async filesFor(owner, remote, { slug, text, copyOf }) {
      const files = new Map<string, ArticleFileKind>();
      for (const [name, { regular }] of remote.directories.get(slug) ?? []) {
        files.set(name, regular ? (kindOfName(name) ?? "other") : "symlink");
      }
      const index = stored(await store.readImages());
      for (const name of listImageNames(text ?? "")) {
        if (files.get(name) === "symlink") continue;
        const kind = kindOfName(name);
        if (kind !== null) {
          const found = findImage(index, lineage(slug, copyOf), name);
          if (found !== null) files.set(name, kind);
          continue;
        }
        // Another name tells nothing about the content, so the image itself is looked at.
        const { image, problem } = await loadImage(owner, slug, name);
        if (image !== null) {
          const bytes = new Uint8Array(await image.arrayBuffer());
          files.set(name, detectImageKind(bytes));
        } else if (
          problem.from === "storage" ||
          problem.failure.kind !== "missing"
        ) {
          throw new Interrupted(problem);
        }
      }
      return files;
    },

    loadImage,
  };
}
