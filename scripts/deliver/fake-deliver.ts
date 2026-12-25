/** What the tests of the delivery share: articles, events without a real signature, and GitHub. */
import { createHash } from "node:crypto";
import type { EventTemplate, NostrEvent } from "nostr-tools/pure";
import { type Article, parseArticle } from "./articles";

/** The text of an article file as the importer writes it. */
export function articleText(
  slug: string,
  {
    body = "本文",
    tags = ["技術"],
    zenn = false,
  }: { body?: string; tags?: string[]; zenn?: boolean } = {},
): string {
  return [
    "---",
    `title: ${slug} の題`,
    `slug: ${slug}`,
    "date: 2026-12-25T00:00:00Z",
    `tags: [${tags.join(", ")}]`,
    "emoji: 💻",
    "description: 要約",
    ...(zenn ? ["zenn: true"] : []),
    "---",
    "",
    body,
    "",
  ].join("\n");
}

/** The article of {@link articleText}. */
export function article(
  slug: string,
  options?: Parameters<typeof articleText>[1],
): Article {
  const parsed = parseArticle(slug, articleText(slug, options));
  if (parsed === null) throw new Error(`Not an article: ${slug}`);
  return parsed;
}

/** An event with an ID made from its content and no valid signature, which is slow to make. */
export function fakeSign(template: EventTemplate, pubkey: string): NostrEvent {
  const id = createHash("sha256")
    .update(JSON.stringify([pubkey, template]))
    .digest("hex");
  return { ...template, pubkey, id, sig: "" };
}

const GIT = "https://api.github.com/repos/neverclear86/zenn-contents/git";

const sha1 = (text: string) => createHash("sha1").update(text).digest("hex");

/** zenn-contents behind the Git database API, for the requests that the delivery sends. */
export class FakeZenn {
  /** The requests received, as `<METHOD> <path>`. */
  requests: string[] = [];
  /** The messages of the commits made. */
  commits: string[] = [];
  /** Called before a request is answered; a response replaces the answer. */
  intercept: ((request: string) => Response | undefined) | undefined;
  private written: Record<string, string> = {};

  constructor(public files: Record<string, string> = {}) {}

  readonly fetch: typeof fetch = async (input, init) => {
    const path = String(input).replace(GIT, "");
    const request = `${init?.method ?? "GET"} ${path}`;
    this.requests.push(request);
    const answer = this.intercept?.(request);
    if (answer !== undefined) return answer;
    const payload = init?.body ? JSON.parse(String(init.body)) : undefined;
    const head = sha1(`commit ${this.commits.length}`);
    if (request === "GET /ref/heads/master") {
      return Response.json({ object: { sha: head } });
    }
    if (request === `GET /commits/${head}`) {
      return Response.json({ tree: { sha: sha1("tree") } });
    }
    if (request === `GET /trees/${sha1("tree")}?recursive=1`) {
      const tree = Object.entries(this.files).map(([file, text]) => ({
        path: file,
        mode: "100644",
        type: "blob",
        sha: this.blobSha(text),
      }));
      return Response.json({ truncated: false, tree });
    }
    if (path.startsWith("/blobs/")) {
      const text = Object.values(this.files).find((value) =>
        path.endsWith(this.blobSha(value)),
      );
      return Response.json({
        encoding: "base64",
        content: Buffer.from(text ?? "").toString("base64"),
      });
    }
    if (request === "POST /trees") {
      this.written = Object.fromEntries(
        payload.tree.map((entry: { path: string; content: string }) => [
          entry.path,
          entry.content,
        ]),
      );
      return Response.json({ sha: sha1("new tree") });
    }
    if (request === "POST /commits") {
      this.commits.push(payload.message);
      return Response.json({ sha: sha1("new commit") });
    }
    if (request === "PATCH /refs/heads/master") {
      this.files = { ...this.files, ...this.written };
      return Response.json({});
    }
    return new Response("unknown", { status: 599 });
  };

  private blobSha(text: string): string {
    return sha1(`blob ${Buffer.byteLength(text)}\0${text}`);
  }
}
