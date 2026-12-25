import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  formatKnownSlugs,
  parseKnownSlugs,
  readHistorySlugs,
  unknownWithdrawals,
} from "./withdrawals";

let root: string;
let origin: string;

function git(directory: string, ...args: string[]): string {
  return execFileSync(
    "git",
    [
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.com",
      "-c",
      "commit.gpgsign=false",
      "-C",
      directory,
      ...args,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  );
}

function write(slug: string, text: string, file = "index.md"): void {
  mkdirSync(join(origin, "articles", slug), { recursive: true });
  writeFileSync(join(origin, "articles", slug, file), text);
}

function commit(message: string): void {
  git(origin, "add", "-A");
  git(origin, "commit", "--allow-empty", "-m", message);
}

async function slugsOf(clone: string): Promise<string[]> {
  const read = await readHistorySlugs(clone);
  if (!read.ok) throw new Error("git failed");
  return [...read.slugs].sort();
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "deliver-history-"));
  origin = join(root, "origin");
  mkdirSync(origin);
  git(origin, "init", "-b", "main");
  commit("first");
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("readHistorySlugs", () => {
  it("消した記事も含めて、履歴に出てきた slug を返す", async () => {
    write("20261225-aaaaaa", "a");
    commit("add a");
    rmSync(join(origin, "articles"), { recursive: true });
    write("20261225-bbbbbb", "b");
    write("20261225-cccccc", "", "only-an-image.webp");
    commit("remove a, add b");
    expect(await slugsOf(origin)).toEqual([
      "20261225-aaaaaa",
      "20261225-bbbbbb",
    ]);
  });

  it("日本語の名前を引用符付きにしない", async () => {
    write("日本語の記事", "a");
    commit("add");
    expect(await slugsOf(origin)).toEqual(["日本語の記事"]);
  });

  it("マージで捨てられた側にだけ出てきた記事も返す", async () => {
    git(origin, "checkout", "-b", "side");
    git(origin, "checkout", "main");
    write("20261225-aaaaaa", "a");
    commit("add a");
    git(origin, "checkout", "side");
    git(origin, "merge", "--no-commit", "--no-ff", "-s", "ours", "main");
    commit("merge without a");
    expect(await slugsOf(origin)).toEqual(["20261225-aaaaaa"]);
  });

  it("中身を持たない clone でも、元のリポジトリに取りに行かずに読める", async () => {
    const text = Array.from({ length: 50 }, (_, i) => `line ${i}`).join("\n");
    write("20261225-aaaaaa", text);
    commit("add a");
    // A similar file under another name, which the detection of renames would read.
    rmSync(join(origin, "articles"), { recursive: true });
    write("20261225-bbbbbb", `${text}\nmore`);
    commit("replace a with b");
    git(origin, "config", "uploadpack.allowFilter", "true");
    const clone = join(root, "clone");
    git(
      root,
      "clone",
      "--filter=blob:none",
      "--no-checkout",
      `file://${origin}`,
      clone,
    );
    renameSync(origin, join(root, "moved"));
    // The contents are missing indeed: detecting renames fails here.
    expect(() =>
      git(clone, "log", "-M", "--format=", "--name-only", "--", "articles/"),
    ).toThrow();
    expect(await slugsOf(clone)).toEqual([
      "20261225-aaaaaa",
      "20261225-bbbbbb",
    ]);
  });

  it("git が失敗したら、空の一覧にせず失敗にする", async () => {
    expect(await readHistorySlugs(join(root, "none"))).toEqual({ ok: false });
  });
});

describe("一覧のファイル", () => {
  it("書いて読むと同じになる", () => {
    const slugs = new Set(["b", "a"]);
    expect(formatKnownSlugs(slugs)).toBe("a\nb\n");
    expect(parseKnownSlugs(formatKnownSlugs(slugs))).toEqual(slugs);
    expect(parseKnownSlugs("")).toEqual(new Set());
  });
});

describe("unknownWithdrawals", () => {
  it("履歴に無いものだけを、重ねずに返す", () => {
    expect(unknownWithdrawals(["b", "a", "c", "b"], new Set(["a"]))).toEqual([
      "b",
      "c",
    ]);
  });
});
