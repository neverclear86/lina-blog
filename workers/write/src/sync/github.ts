import type {
  Clock,
  CommitStatus,
  GitHub,
  GitHubFailure,
  GitHubResult,
  ListedCommit,
  TreeFile,
} from "./ports";

const API = "https://api.github.com";
const TIMEOUT_MS = 30_000;
const IMAGE_TIMEOUT_MS = 60_000;
const SHA = /^[0-9a-f]{40}$/;

/** How long to wait when GitHub does not say it. Its documentation asks for a minute. */
const LIMIT_WAIT_MS = 60_000;
/** The limits start anew every hour, so a longer wait comes from a clock that is wrong. */
const LONGEST_LIMIT_MS = 60 * 60_000;

/** How many bytes are made into characters at once. More arguments overflow the stack. */
const CHUNK = 0x8000;

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let at = 0; at < bytes.length; at += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(at, at + CHUNK));
  }
  return btoa(binary);
}

/** Reads base64 that GitHub has broken into lines, which `atob` skips. */
function fromBase64(base64: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

/**
 * Reads UTF-8 as it is, with a byte order mark. Bytes that are not UTF-8 give `null` and not
 * replacement characters: the sync would write those back over the original.
 */
function decodeText(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } catch {
    return null;
  }
}

/**
 * The text with halves of a surrogate pair replaced, as UTF-8 cannot hold them. JSON would carry
 * them as escapes, which GitHub may refuse for ever.
 */
function wellFormed(text: string): string {
  return new TextDecoder("utf-8", { ignoreBOM: true }).decode(
    new TextEncoder().encode(text),
  );
}

type Json = { [key: string]: unknown };

function isJson(value: unknown): value is Json {
  return typeof value === "object" && value !== null;
}

function asSha(value: unknown): string | null {
  return typeof value === "string" && SHA.test(value) ? value : null;
}

function asDate(value: unknown): number | null {
  const date = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isNaN(date) ? null : date;
}

/** When to try again after an answer that says there were too many requests, or `null`. */
function limitUntil(
  response: Response,
  message: string,
  now: number,
): number | null {
  const { status, headers } = response;
  const after = headers.get("retry-after");
  const spent = headers.get("x-ratelimit-remaining") === "0";
  const limited =
    status === 429 ||
    (status === 403 &&
      (after !== null || spent || /rate limit/i.test(message)));
  if (!limited) return null;
  const seconds = Number(after ?? Number.NaN);
  const reset = Number(headers.get("x-ratelimit-reset") ?? Number.NaN) * 1000;
  let until = now + LIMIT_WAIT_MS;
  if (seconds >= 0) until = now + seconds * 1000;
  else if (spent && reset > now) until = reset;
  return Math.min(until, now + LONGEST_LIMIT_MS);
}

type Request = {
  /** The path below the repository, such as `/git/ref/heads/main`. */
  path: string;
  send?: { method: "POST" | "PATCH"; payload: unknown };
  timeoutMs?: number;
};

/**
 * Makes the {@link GitHub} of a repository. The browser calls the API directly.
 *
 * Every request is sent with `cache: "no-store"`: GitHub allows an answer to be kept for 60
 * seconds, and an old `main` would only cost a round.
 *
 * @param options.token The token of this device. It is only sent to `api.github.com`, and no
 *   failure holds it.
 * @param options.repository `owner/name`.
 * @param options.fetch The `fetch` to call. Tests pass a stub.
 */
export function openGitHub(options: {
  token: string;
  repository: string;
  clock: Pick<Clock, "now" | "after">;
  fetch?: typeof fetch;
}): GitHub {
  const { token, repository, clock } = options;
  // Called as a plain function: a browser refuses `fetch` with another `this`.
  const fetchImpl = options.fetch ?? fetch;
  const base = `${API}/repos/${repository}`;

  async function request(
    { path, send, timeoutMs = TIMEOUT_MS }: Request,
    /** Whether a 404 may mean that the whole repository is not there. */
    checkRepository = true,
  ): Promise<GitHubResult<unknown>> {
    const abort = new AbortController();
    const cancel = clock.after(timeoutMs, () => abort.abort());
    let response: Response;
    let text: string;
    try {
      response = await fetchImpl(`${base}${path}`, {
        method: send?.method ?? "GET",
        cache: "no-store",
        signal: abort.signal,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28",
          ...(send && { "Content-Type": "application/json" }),
        },
        ...(send && { body: JSON.stringify(send.payload) }),
      });
      text = await response.text();
    } catch {
      return { ok: false, failure: { kind: "unreachable" } };
    } finally {
      cancel();
    }
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      if (response.ok) return unexpected(path);
    }
    if (response.ok) return { ok: true, value: body };

    const { status } = response;
    const message =
      isJson(body) && typeof body.message === "string" ? body.message : "";
    const until = limitUntil(response, message, clock.now());
    const failure = (): GitHubFailure => {
      if (until !== null) return { kind: "limit", until };
      if (status === 401) return { kind: "key" };
      if (status === 403) return { kind: "permission" };
      if (status === 422) return { kind: "refused", message };
      return { kind: "other", status, message };
    };
    if (status !== 404) return { ok: false, failure: failure() };
    if (!checkRepository) {
      return { ok: false, failure: { kind: "repository" } };
    }
    // GitHub answers 404 for a missing commit and for a repository the token cannot see.
    const seen = await request({ path: "" }, false);
    return seen.ok ? { ok: false, failure: { kind: "missing" } } : seen;
  }

  function unexpected(path: string): { ok: false; failure: GitHubFailure } {
    const message = `Unexpected answer of ${path.split("?")[0]}`;
    return { ok: false, failure: { kind: "other", status: null, message } };
  }

  /** Sends a request and reads its answer. `read` gives `null` for an answer in another form. */
  async function ask<T>(
    asked: Request,
    read: (body: Json) => T | null,
  ): Promise<GitHubResult<T>> {
    const answer = await request(asked);
    if (!answer.ok) return answer;
    const value = isJson(answer.value) ? read(answer.value) : null;
    return value === null ? unexpected(asked.path) : { ok: true, value };
  }

  const post = (path: string, payload: unknown, timeoutMs?: number) =>
    ask({ path, send: { method: "POST", payload }, timeoutMs }, (body) =>
      asSha(body.sha),
    );

  function readBytes(
    blob: string,
    timeoutMs: number,
  ): Promise<GitHubResult<Uint8Array>> {
    return ask({ path: `/git/blobs/${blob}`, timeoutMs }, (body) =>
      body.encoding === "base64" && typeof body.content === "string"
        ? fromBase64(body.content)
        : null,
    );
  }

  return {
    readMain: () =>
      ask({ path: "/git/ref/heads/main" }, ({ object }) =>
        isJson(object) ? asSha(object.sha) : null,
      ),

    readCommit: (commit) =>
      ask({ path: `/git/commits/${commit}` }, (body) => {
        const tree = isJson(body.tree) ? asSha(body.tree.sha) : null;
        return tree === null ? null : { tree };
      }),

    readTree: (tree) =>
      ask({ path: `/git/trees/${tree}?recursive=1` }, (body) => {
        // An article that is missing from a cut list would be taken for a deleted one.
        if (!Array.isArray(body.tree) || body.truncated !== false) return null;
        const files: TreeFile[] = [];
        for (const entry of body.tree as unknown[]) {
          if (!isJson(entry)) return null;
          if (entry.type === "tree") continue;
          const sha = asSha(entry.sha);
          if (typeof entry.path !== "string" || sha === null) return null;
          const regular = entry.mode === "100644" || entry.mode === "100755";
          files.push({ path: entry.path, sha, regular });
        }
        return files;
      }),

    async readText(blob) {
      const read = await readBytes(blob, TIMEOUT_MS);
      return read.ok ? { ok: true, value: decodeText(read.value) } : read;
    },

    readBytes: (blob) => readBytes(blob, IMAGE_TIMEOUT_MS),

    createBlob: (bytes) =>
      post(
        "/git/blobs",
        { content: toBase64(bytes), encoding: "base64" },
        IMAGE_TIMEOUT_MS,
      ),

    createTree: (baseTree, changes) =>
      post("/git/trees", {
        base_tree: baseTree,
        tree: changes.map((change) => ({
          path: change.path,
          mode: "100644",
          type: "blob",
          ...("text" in change
            ? { content: wellFormed(change.text) }
            : { sha: change.sha }),
        })),
      }),

    createCommit: ({ message, tree, parent }) =>
      post("/git/commits", { message, tree, parents: [parent] }),

    async moveMain(commit) {
      const moved = await ask(
        {
          path: "/git/refs/heads/main",
          send: { method: "PATCH", payload: { sha: commit, force: false } },
        },
        () => true,
      );
      return moved.ok ? { ok: true, value: null } : moved;
    },

    compare: (from, to) =>
      // The changed files come with the first page whatever its size, the commits do not.
      ask({ path: `/compare/${from}...${to}?per_page=1` }, ({ status }) => {
        if (status === "identical") return "same";
        return status === "ahead" ||
          status === "behind" ||
          status === "diverged"
          ? status
          : null;
      }),

    async listCommits(from, page) {
      const path = `/commits?sha=${from}&per_page=100&page=${page}`;
      const answer = await request({ path });
      if (!answer.ok) return answer;
      if (!Array.isArray(answer.value)) return unexpected(path);
      const commits: ListedCommit[] = [];
      for (const entry of answer.value as unknown[]) {
        const commit = isJson(entry) && isJson(entry.commit) && entry.commit;
        if (!commit) return unexpected(path);
        const { message, committer } = commit;
        const sha = asSha((entry as Json).sha);
        const date = isJson(committer) ? asDate(committer.date) : null;
        if (sha === null || typeof message !== "string" || date === null) {
          return unexpected(path);
        }
        commits.push({ sha, message, date });
      }
      return { ok: true, value: commits };
    },

    readStatuses: (commit) =>
      ask({ path: `/commits/${commit}/status?per_page=100` }, (body) => {
        if (!Array.isArray(body.statuses)) return null;
        const statuses: CommitStatus[] = [];
        for (const entry of body.statuses as unknown[]) {
          if (!isJson(entry)) return null;
          const { context, state, description, target_url: url } = entry;
          const date = asDate(entry.created_at);
          if (typeof context !== "string" || date === null) return null;
          if (
            state !== "pending" &&
            state !== "success" &&
            state !== "failure" &&
            state !== "error"
          ) {
            return null;
          }
          statuses.push({
            context,
            state,
            description: typeof description === "string" ? description : "",
            url: typeof url === "string" ? url : null,
            date,
          });
        }
        return statuses;
      }),
  };
}
