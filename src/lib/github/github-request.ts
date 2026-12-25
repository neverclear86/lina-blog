/**
 * One request to the Git database API of GitHub, which `github-commit.ts` and `github-read.ts`
 * are built from.
 */

const DEFAULT_API_URL = "https://api.github.com";
const DEFAULT_REPO = "neverclear86/lina-blog";
const SHA_PATTERN = /^[0-9a-f]{40}$/;

/**
 * Outcome of one request to GitHub. `status` is the status of a non-2xx answer, and `null`
 * when GitHub could not be reached or answered a body that is not JSON.
 */
export type GitHubResponse =
  | { ok: true; body: unknown }
  | { ok: false; status: number | null; message: string };

/**
 * Sends one request to the Git database API of a repository and reads its JSON body.
 *
 * @param fetchImpl The `fetch` to call, as a plain function (see `commitFiles` in
 *   `github-commit.ts`).
 * @param url Full URL of the request.
 * @param token GitHub token sent as `Authorization: Bearer <token>`.
 * @param what What the request does, as a phrase for the messages, such as `creating a tree`.
 * @param send Method and JSON payload of a `POST` or `PATCH`. A `GET` is sent when it is not
 *   given. The body of a `PATCH` answer is not read.
 * @returns The parsed body (`null` for a `PATCH`), or a failure with its status and message.
 *   It never throws.
 */
export async function requestGitHub(
  fetchImpl: typeof fetch,
  url: string,
  token: string,
  what: string,
  send?: { method: "POST" | "PATCH"; payload: unknown },
): Promise<GitHubResponse> {
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "User-Agent": "lina-blog-publish",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  let res: Response;
  try {
    res = await fetchImpl(
      url,
      send
        ? {
            method: send.method,
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify(send.payload),
          }
        : { headers },
    );
  } catch {
    return {
      ok: false,
      status: null,
      message: `Could not reach GitHub when ${what}.`,
    };
  }
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      message: `GitHub answered ${res.status} when ${what}.`,
    };
  }
  if (send?.method === "PATCH") {
    return { ok: true, body: null };
  }
  try {
    return { ok: true, body: await res.json() };
  } catch {
    return {
      ok: false,
      status: null,
      message: `GitHub answered an unexpected body when ${what}.`,
    };
  }
}

/** Base URL of the Git database API of `repo` (`owner/name`), without a trailing slash. */
export function gitApiUrl(
  apiUrl: string | undefined,
  repo: string | undefined,
): string {
  return `${apiUrl ?? DEFAULT_API_URL}/repos/${repo ?? DEFAULT_REPO}/git`;
}

/** Returns `value` when it is a SHA of 40 lowercase hexadecimal digits, otherwise `null`. */
export function asSha(value: unknown): string | null {
  return typeof value === "string" && SHA_PATTERN.test(value) ? value : null;
}
