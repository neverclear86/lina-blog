import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ROOT = new URL("../../", import.meta.url);

/**
 * The files of the repository, without those that Git ignores. A test that looked at the disk would
 * find the output of a build and pass only where one has run.
 */
const FILES = execFileSync("git", ["ls-files", "-zco", "--exclude-standard"], {
  cwd: ROOT,
  encoding: "utf8",
})
  .split("\0")
  .filter((path) => path !== "" && existsSync(new URL(encodeURI(path), ROOT)));

/** The documents of the repository: `README.md`, `AGENTS.md` and `docs/`. */
const DOCUMENTS = FILES.filter((path) =>
  /^(?:README\.md|AGENTS\.md|docs\/.+\.md)$/.test(path),
);

/** What a build or the import of the articles writes, so that a clone does not have it. */
const WRITTEN = [
  /^workers\/write\/\.cloudflare\//,
  /^public\/img\//,
  /^src\/content\/blog\//,
];

/** Returns the text of a document without its code blocks. */
const read = (path: string) =>
  readFileSync(new URL(path, ROOT), "utf8").replace(
    /^(`{3,}).*\n[\s\S]*?^\1$/gm,
    "",
  );

/**
 * Returns the paths that a document names in backticks: those that start with a directory of the
 * repository. A name with a placeholder (`<slug>` or `…`), a wildcard or a space is not a path.
 *
 * `docs/writing-page.md` names the files below `workers/write/` from there.
 */
function namedPaths(document: string): string[] {
  return [...read(document).matchAll(/`([^`\n]+)`/g)]
    .map(([, text]) => text)
    .filter((text) =>
      /^(?:\.github|docs|public|scripts|src|workers)\/[^\s<>*…]*$/.test(text),
    );
}

/** Whether `path` is a file of the repository or a directory that holds one. */
function exists(path: string): boolean {
  const directory = path.endsWith("/") ? path : `${path}/`;
  return FILES.some((file) => file === path || file.startsWith(directory));
}

/** Whether a path that `document` names is there. */
function isThere(document: string, path: string): boolean {
  return (
    exists(path) ||
    (document === "docs/writing-page.md" && exists(`workers/write/${path}`))
  );
}

/** Returns the anchors of the headings of a document, as GitHub makes them. */
function anchors(document: string): string[] {
  return [...read(document).matchAll(/^#{1,6} (.+)$/gm)].map(([, heading]) =>
    heading
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, "")
      .replaceAll(" ", "-"),
  );
}

describe.each(DOCUMENTS)("%s", (document) => {
  it("名前を挙げたファイルとディレクトリがある", () => {
    const missing = namedPaths(document).filter(
      (path) =>
        !WRITTEN.some((pattern) => pattern.test(path)) &&
        !isThere(document, path),
    );
    expect(missing).toEqual([]);
  });

  it("リンク先のファイルと見出しがある", () => {
    const prose = read(document).replace(/`[^`\n]+`/g, "");
    const links = [
      ...prose.matchAll(/\]\((?!https?:)([^)\s]+)\)/g),
      ...prose.matchAll(/ (?:src|href)="(?!https?:)([^"]+)"/g),
    ]
      .map(([, href]) => new URL(href, new URL(document, "file:///")))
      .map(({ pathname, hash }) => ({ path: pathname.slice(1), hash }));
    const broken = links.filter(
      ({ path, hash }) =>
        !exists(path) ||
        (hash !== "" && !anchors(path).includes(decodeURI(hash.slice(1)))),
    );
    expect(broken).toEqual([]);
  });
});
