import type {
  CommitOrder,
  CommitStatus,
  GitHub,
  GitHubFailure,
  GitHubResult,
  ListedCommit,
} from "./ports";

type FakeCommit = {
  parent: string | null;
  tree: string;
  message: string;
  depth: number;
  date: number;
  /** The connection that made it. */
  author: string;
};

type FakeTree = ReadonlyMap<string, { sha: string; regular: boolean }>;

/** A file for {@link FakeGitHub.write}: its content, or `null` to delete it. */
export type FakeChange = { path: string; content: string | Uint8Array | null };

/** What the network does to one request, decided for each. */
export type Weather = {
  /** Waits for the turn of the request. */
  turn(): Promise<void>;
  /** Whether something with this probability happens. */
  chance(probability: number): boolean;
  /** The probability that `main` is answered as it was a while ago. */
  stale: number;
};

export const FAIR: Weather = {
  turn: () => Promise.resolve(),
  chance: () => false,
  stale: 0,
};

const NO_ANSWER: GitHubFailure = { kind: "unreachable" };
const MISSING: GitHubFailure = { kind: "missing" };

const refused = (message: string): GitHubFailure => ({
  kind: "refused",
  message,
});
const fail = (failure: GitHubFailure) => ({ ok: false, failure }) as const;
const give = <T>(value: T) => ({ ok: true, value }) as const;

/**
 * A repository that behaves like the one on GitHub, as far as the sync can tell. The SHAs are
 * numbers, the same for the same content.
 */
export class FakeGitHub {
  readonly commits = new Map<string, FakeCommit>();
  readonly trees = new Map<string, FakeTree>();
  readonly blobs = new Map<string, string | Uint8Array>();
  readonly statuses = new Map<string, CommitStatus[]>();
  main: string;
  /** Every commit that `main` has pointed to. */
  readonly past: string[] = [];
  /** Requests to move `main` whose sender has given up, but which can still arrive. */
  readonly late: string[] = [];
  /** Called when `main` moves forward. */
  onMove: (from: string, to: string) => void = () => {};
  now: () => number = () => 0;

  #count = 0;
  readonly #known = new Map<string, string>();

  constructor() {
    this.main = this.#addRoot(new Map());
    this.past.push(this.main);
  }

  #addRoot(files: FakeTree): string {
    const tree = this.#add(this.trees, files);
    const commit = { parent: null, tree, message: "first\n", depth: 0 };
    return this.#add(this.commits, { ...commit, date: 0, author: "" });
  }

  #sha(): string {
    return (++this.#count).toString(16).padStart(40, "0");
  }

  #add<T>(map: Map<string, T>, value: T): string {
    const sha = this.#sha();
    map.set(sha, value);
    return sha;
  }

  addBlob(content: string | Uint8Array): string {
    const key =
      typeof content === "string"
        ? content
        : `\0${String.fromCharCode(...content)}`;
    const sha = this.#known.get(key) ?? this.#sha();
    this.#known.set(key, sha);
    this.blobs.set(sha, content);
    return sha;
  }

  treeOf(commit = this.main): FakeTree {
    return this.trees.get(this.commits.get(commit)?.tree ?? "") ?? new Map();
  }

  /** The content of a file in `main` as text, or `null` when there is none. */
  read(path: string, commit = this.main): string | null {
    const sha = this.treeOf(commit).get(path)?.sha;
    const content = sha === undefined ? undefined : this.blobs.get(sha);
    if (content === undefined) return null;
    return typeof content === "string"
      ? content
      : new TextDecoder().decode(content);
  }

  /** The texts of the articles of a commit, by slug. */
  articles(commit = this.main): Map<string, string> {
    const articles = new Map<string, string>();
    for (const path of this.treeOf(commit).keys()) {
      const slug = /^articles\/([^/]+)\/index\.md$/.exec(path)?.[1];
      if (slug !== undefined) {
        articles.set(slug, this.read(path, commit) ?? "");
      }
    }
    return articles;
  }

  addCommit(
    parent: string,
    tree: string,
    message: string,
    author = "",
  ): string {
    const depth = (this.commits.get(parent)?.depth ?? 0) + 1;
    const date = this.now();
    const commit = { parent, tree, message, depth, date, author };
    return this.#add(this.commits, commit);
  }

  /** Commits files on top of `parent`, without moving `main`. */
  write(
    parent: string,
    changes: readonly FakeChange[],
    message: string,
  ): string {
    const files = new Map(this.treeOf(parent));
    for (const { path, content } of changes) {
      if (content === null) files.delete(path);
      else files.set(path, { sha: this.addBlob(content), regular: true });
    }
    return this.addCommit(parent, this.#add(this.trees, files), message);
  }

  /** What a push from a clone does. */
  push(changes: readonly FakeChange[], message = "vim\n"): string {
    const commit = this.write(this.main, changes, message);
    this.land(commit);
    return commit;
  }

  contains(commit: string, ancestor: string): boolean {
    const depth = this.commits.get(ancestor)?.depth ?? Number.NaN;
    let at: string | null = commit;
    while (at !== null) {
      const found: FakeCommit | undefined = this.commits.get(at);
      if (found === undefined || found.depth <= depth) break;
      at = found.parent;
    }
    return at === ancestor;
  }

  /** Moves `main` forward, or answers `false` when the commit does not follow it. */
  land(commit: string): boolean {
    if (!this.commits.has(commit) || !this.contains(commit, this.main)) {
      return false;
    }
    if (commit === this.main) return true;
    const from = this.main;
    this.main = commit;
    this.past.push(commit);
    this.onMove(from, commit);
    return true;
  }

  /** What `git push --force` does. */
  force(commit: string): void {
    this.main = commit;
    this.past.push(commit);
  }

  /** Makes the repository anew, with one commit that has the same files or none. */
  remake(keepsFiles: boolean): void {
    this.main = this.#addRoot(keepsFiles ? this.treeOf() : new Map());
    this.past.splice(0, this.past.length, this.main);
    this.statuses.clear();
    this.collectGarbage();
  }

  /** Drops what `main` does not contain, as GitHub does after a while. */
  collectGarbage(): void {
    const kept = new Set<string>();
    for (let at: string | null = this.main; at !== null; ) {
      const commit: FakeCommit | undefined = this.commits.get(at);
      if (commit === undefined) break;
      kept.add(at).add(commit.tree);
      for (const { sha } of this.trees.get(commit.tree)?.values() ?? []) {
        kept.add(sha);
      }
      at = commit.parent;
    }
    for (const map of [this.commits, this.trees, this.blobs]) {
      for (const sha of map.keys()) if (!kept.has(sha)) map.delete(sha);
    }
  }

  compare(from: string, to: string): CommitOrder | null {
    if (!this.commits.has(from) || !this.commits.has(to)) return null;
    if (from === to) return "same";
    if (this.contains(to, from)) return "ahead";
    return this.contains(from, to) ? "behind" : "diverged";
  }

  list(from: string, page: number): ListedCommit[] {
    const list: ListedCommit[] = [];
    for (let at: string | null = from; at !== null; ) {
      const commit: FakeCommit | undefined = this.commits.get(at);
      if (commit === undefined) break;
      const { message, date } = commit;
      list.push({ sha: at, message, date });
      at = commit.parent;
    }
    return list.slice((page - 1) * 100, page * 100);
  }

  setStatus(commit: string, status: CommitStatus): void {
    const others = (this.statuses.get(commit) ?? []).filter(
      ({ context }) => context !== status.context,
    );
    this.statuses.set(commit, [...others, status]);
  }

  /** The API as one page reaches it. */
  connect({ turn, chance, stale }: Weather = FAIR, author = ""): GitHub {
    const ask = async <T>(
      answer: () => GitHubResult<T>,
    ): Promise<GitHubResult<T>> => {
      await turn();
      if (chance(0.02)) {
        if (chance(0.7)) return fail(NO_ANSWER);
        if (chance(0.5)) return fail({ kind: "limit", until: 0 });
        return fail({ kind: "other", status: 502, message: "" });
      }
      return answer();
    };
    const find = <T>(
      map: ReadonlyMap<string, T>,
      sha: string,
    ): GitHubResult<T> => {
      const found = map.get(sha);
      return found === undefined ? fail(MISSING) : give(found);
    };

    return {
      readMain: () =>
        ask(() => {
          const recent = this.past.slice(-4);
          for (const old of recent) if (chance(stale / 4)) return give(old);
          return give(this.main);
        }),
      readCommit: (commit) => ask(() => find(this.commits, commit)),
      readTree: (tree) =>
        ask(() => {
          const found = find(this.trees, tree);
          if (!found.ok) return found;
          return give([...found.value].map(([path, it]) => ({ path, ...it })));
        }),
      readText: (blob) =>
        ask(() => {
          const found = find(this.blobs, blob);
          if (!found.ok || typeof found.value === "string") {
            return found as GitHubResult<string>;
          }
          try {
            const decoder = new TextDecoder("utf-8", { fatal: true });
            return give(decoder.decode(found.value));
          } catch {
            return give(null);
          }
        }),
      readBytes: (blob) =>
        ask(() => {
          const found = find(this.blobs, blob);
          if (!found.ok || typeof found.value !== "string") {
            return found as GitHubResult<Uint8Array>;
          }
          return give(new TextEncoder().encode(found.value));
        }),
      createBlob: (bytes) => ask(() => give(this.addBlob(bytes))),
      createTree: (base, changes) =>
        ask(() => {
          const files = this.trees.get(base);
          if (files === undefined) return fail(MISSING);
          const made = new Map(files);
          for (const change of changes) {
            const { path } = change;
            if ("text" in change) {
              made.set(path, { sha: this.addBlob(change.text), regular: true });
            } else if (change.sha === null) {
              if (!made.delete(path)) return fail(refused("not a file"));
            } else if (this.blobs.has(change.sha)) {
              made.set(path, { sha: change.sha, regular: true });
            } else {
              return fail(refused("tree.sha is not a valid blob"));
            }
          }
          return give(this.#add(this.trees, made));
        }),
      createCommit: ({ message, tree, parent }) =>
        ask(() =>
          this.trees.has(tree) && this.commits.has(parent)
            ? give(this.addCommit(parent, tree, message, author))
            : fail(refused("Tree SHA does not exist")),
        ),
      moveMain: async (commit) => {
        if (chance(0.04)) {
          await turn();
          this.late.push(commit);
          return fail(NO_ANSWER);
        }
        const moved = await ask<null>(() => {
          if (chance(0.01)) return fail(refused("Repository rule violations"));
          return this.land(commit)
            ? give(null)
            : fail(refused("Update is not a fast forward"));
        });
        return moved.ok && chance(0.08) ? fail(NO_ANSWER) : moved;
      },
      compare: (from, to) =>
        ask(() => {
          const order = this.compare(from, to);
          return order === null ? fail(MISSING) : give(order);
        }),
      listCommits: (from, page) =>
        ask(() =>
          this.commits.has(from) ? give(this.list(from, page)) : fail(MISSING),
        ),
      readStatuses: (commit) =>
        ask(() => give(this.statuses.get(commit) ?? [])),
    };
  }
}

/** A `fetch` that answers in the form of the API of GitHub, for the tests of `github.ts`. */
export function fetchFrom(github: GitHub, repository: string): typeof fetch {
  const root = `https://api.github.com/repos/${repository}`;
  const iso = (date: number) => new Date(date).toISOString();
  const toBase64 = (bytes: Uint8Array) =>
    btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));

  async function answer<T>(
    asked: Promise<GitHubResult<T>>,
    body: (value: T) => unknown,
  ): Promise<Response> {
    const result = await asked;
    if (result.ok) return Response.json(body(result.value));
    const { failure } = result;
    const statuses = { key: 401, permission: 403, missing: 404, refused: 422 };
    if (failure.kind === "limit") {
      return Response.json(
        {},
        { status: 429, headers: { "retry-after": "1" } },
      );
    }
    if (failure.kind === "other") {
      return Response.json({}, { status: failure.status ?? 500 });
    }
    if (failure.kind === "unreachable" || failure.kind === "repository") {
      throw new TypeError("Failed to fetch");
    }
    const message = failure.kind === "refused" ? failure.message : "";
    return Response.json({ message }, { status: statuses[failure.kind] });
  }

  const sha = (value: string) => ({ sha: value });
  return async (input, init) => {
    const url = new URL(String(input));
    const path = `${url.origin}${url.pathname}`.slice(root.length);
    const [, area, kind, id] = path.split("/");
    const payload = init?.body ? JSON.parse(String(init.body)) : null;
    if (path === "") return Response.json({});
    if (path === "/git/ref/heads/main") {
      return answer(github.readMain(), (main) => ({ object: sha(main) }));
    }
    if (path === "/git/refs/heads/main") {
      return answer(github.moveMain(payload.sha), () => ({}));
    }
    if (area === "compare") {
      const [from = "", to = ""] = (kind ?? "").split("...");
      return answer(github.compare(from, to), (order) => ({
        status: order === "same" ? "identical" : order,
      }));
    }
    if (area === "commits" && id === "status") {
      return answer(github.readStatuses(kind ?? ""), (statuses) => ({
        statuses: statuses.map(({ url: target_url, date, ...status }) => ({
          ...status,
          target_url,
          created_at: iso(date),
        })),
      }));
    }
    if (area === "commits") {
      const from = url.searchParams.get("sha") ?? "";
      const page = Number(url.searchParams.get("page"));
      return answer(github.listCommits(from, page), (commits) =>
        commits.map(({ sha, message, date }) => ({
          sha,
          commit: { message, committer: { date: iso(date) } },
        })),
      );
    }
    if (init?.method === "POST" && kind === "blobs") {
      const bytes = Uint8Array.from(atob(payload.content), (char) =>
        char.charCodeAt(0),
      );
      return answer(github.createBlob(bytes), sha);
    }
    if (init?.method === "POST" && kind === "trees") {
      const changes = (
        payload.tree as { path: string; content?: string; sha: string | null }[]
      ).map((entry) =>
        entry.content === undefined
          ? { path: entry.path, sha: entry.sha }
          : { path: entry.path, text: entry.content },
      );
      return answer(github.createTree(payload.base_tree, changes), sha);
    }
    if (init?.method === "POST" && kind === "commits") {
      const { message, tree, parents } = payload;
      const made = github.createCommit({ message, tree, parent: parents[0] });
      return answer(made, sha);
    }
    if (kind === "commits") {
      return answer(github.readCommit(id ?? ""), ({ tree }) => ({
        tree: sha(tree),
      }));
    }
    if (kind === "trees") {
      return answer(github.readTree(id ?? ""), (files) => ({
        truncated: false,
        tree: files.map((file) => ({
          path: file.path,
          sha: file.sha,
          mode: file.regular ? "100644" : "120000",
          type: "blob",
        })),
      }));
    }
    if (kind === "blobs") {
      return answer(github.readBytes(id ?? ""), (bytes) => {
        const content = toBase64(bytes).replace(/.{60}/g, "$&\n");
        return { encoding: "base64", content };
      });
    }
    throw new Error(`Unexpected request: ${init?.method} ${url}`);
  };
}
