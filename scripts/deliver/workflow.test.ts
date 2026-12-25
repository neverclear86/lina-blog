import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parse } from "yaml";

type Step = {
  name?: string;
  run?: string;
  shell?: string;
  env?: Record<string, string>;
};

const workflow = parse(
  readFileSync(
    new URL("../../.github/workflows/deploy.yml", import.meta.url),
    "utf8",
  ),
) as { jobs: { deploy: { steps: Step[] } } };

const { steps } = workflow.jobs.deploy;

/** The only step that a condition is true for. */
function find(what: string, condition: (step: Step) => boolean) {
  const found = steps.filter(condition);
  if (found.length !== 1) throw new Error(`${found.length} steps: ${what}`);
  return found[0];
}

const running = (command: string) =>
  find(command, ({ run }) => run?.includes(command) ?? false);
const named = (name: string) => find(name, (step) => step.name === name);

describe("deploy.yml の鍵", () => {
  it("deliver check には、deliver run と同じ鍵を渡す", () => {
    const { env } = running("bun run deliver run");
    expect(Object.keys(env ?? {}).sort()).toEqual([
      "NOSTR_BUNKER_URL",
      "NOSTR_CLIENT_KEY",
      "ZENN_GITHUB_TOKEN",
    ]);
    expect(running("bun run deliver check").env).toEqual(env);
  });
});

/** Each write of a status, by the arguments of `gh`. It fails while the file `down` matches it. */
const FAKE_GH = `#!/usr/bin/env bash
for argument in "$@"; do
  case "$argument" in
    context=*) context="\${argument#context=}" ;;
    state=*) state="\${argument#state=}" ;;
    description=*) description="\${argument#description=}" ;;
  esac
done
echo "$context" >> "$FAKE/calls"
left=$(cat "$FAKE/down-$context" 2>/dev/null || echo 0)
if [ "$left" -gt 0 ]; then
  echo $((left - 1)) > "$FAKE/down-$context"
  echo "HTTP 502" >&2
  exit 1
fi
echo "$context $state $description" >> "$FAKE/written"
`;

const ALWAYS = 1000;

describe("deploy.yml の結果の報告", () => {
  let root: string;
  /** What the steps so far wrote to `GITHUB_ENV`. */
  let exported: Record<string, string>;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "deliver-workflow-"));
    exported = {};
    mkdirSync(join(root, "bin"));
    for (const [name, text] of [
      ["gh", FAKE_GH],
      ["sleep", '#!/usr/bin/env bash\necho "$1" >> "$FAKE/sleeps"\n'],
    ]) {
      writeFileSync(join(root, "bin", name), text);
      chmodSync(join(root, "bin", name), 0o755);
    }
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  /** Makes the next `times` writes of a context fail. */
  const breakDown = (context: string, times: number) =>
    writeFileSync(join(root, `down-${context}`), `${times}`);

  const lines = (name: string) => {
    try {
      return readFileSync(join(root, name), "utf8").trimEnd().split("\n");
    } catch {
      return [];
    }
  };

  /** Runs a step as GitHub does for `shell: bash`, and returns its exit code. */
  function run(name: string, env: Record<string, string> = {}) {
    const step = named(name);
    expect(step.shell).toBe("bash");
    writeFileSync(join(root, "step.sh"), step.run ?? "");
    writeFileSync(join(root, "env"), "");
    const { status } = spawnSync(
      "bash",
      ["--noprofile", "--norc", "-eo", "pipefail", join(root, "step.sh")],
      {
        encoding: "utf8",
        env: {
          PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
          FAKE: root,
          GITHUB_ENV: join(root, "env"),
          GITHUB_REPOSITORY: "owner/articles",
          GITHUB_SHA: "0".repeat(40),
          RUNNER_TEMP: root,
          RUN_URL: "https://example.com/run",
          TARGET: "1".repeat(40),
          SITE_DESCRIPTION: "出ました",
          DEPLOY: "true",
          JOB_STATUS: "success",
          ...exported,
          ...env,
        },
      },
    );
    for (const line of lines("env").filter((text) => text !== "")) {
      const at = line.indexOf("=");
      exported[line.slice(0, at)] = line.slice(at + 1);
    }
    return status;
  }

  const putResults = () =>
    writeFileSync(
      join(root, "deliver.json"),
      JSON.stringify({
        nostr: { ok: true, description: "2 件を送りました" },
        zenn: { ok: false, description: "Zenn に送れません" },
      }),
    );

  it("サイト、Nostr、Zenn の結果を 1 回ずつ書く", () => {
    putResults();
    expect(run("Report the site")).toBe(0);
    expect(run("Report the rest")).toBe(0);
    expect(lines("written")).toEqual([
      "site success 出ました",
      "nostr success 2 件を送りました",
      "zenn failure Zenn に送れません",
    ]);
    expect(lines("sleeps")).toEqual([]);
  });

  it("書き込みが失敗したら、間をあけてやり直す", () => {
    putResults();
    breakDown("site", 1);
    breakDown("nostr", 2);
    expect(run("Report the site")).toBe(0);
    expect(run("Report the rest")).toBe(0);
    expect(lines("written")).toEqual([
      "site success 出ました",
      "nostr success 2 件を送りました",
      "zenn failure Zenn に送れません",
    ]);
    expect(lines("sleeps")).toHaveLength(3);
  });

  it("1 つを書けなくても残りを書き、最後に失敗で終わる", () => {
    putResults();
    run("Report the site");
    breakDown("nostr", ALWAYS);
    expect(run("Report the rest")).toBe(1);
    expect(lines("written")).toEqual([
      "site success 出ました",
      "zenn failure Zenn に送れません",
    ]);
  });

  it("サイトの結果を書けなくても配信に進み、最後の報告が「出ました」を書く", () => {
    putResults();
    breakDown("site", 3);
    // A failure here would skip the delivery.
    expect(run("Report the site")).toBe(0);
    expect(lines("written")).toEqual([]);
    expect(exported.SITE_DONE).toBe("1");
    expect(run("Report the rest")).toBe(0);
    expect(lines("written")).toEqual([
      "site success 出ました",
      "nostr success 2 件を送りました",
      "zenn failure Zenn に送れません",
    ]);
  });

  it("サイトを出す前に止まったら、3 つとも失敗にする", () => {
    writeFileSync(
      join(root, "site.json"),
      JSON.stringify({ ok: false, description: "記事に問題があります" }),
    );
    breakDown("site", ALWAYS);
    expect(run("Report the rest", { JOB_STATUS: "failure" })).toBe(1);
    expect(lines("written")).toEqual([
      "nostr failure サイトに出せなかったので、送っていません",
      "zenn failure サイトに出せなかったので、送っていません",
    ]);
    breakDown("site", 0);
    expect(run("Report the rest", { JOB_STATUS: "failure" })).toBe(0);
    expect(lines("written")).toContain("site failure 記事に問題があります");
  });

  it("配信の途中で止まったら、サイトの結果は変えずに残りを失敗にする", () => {
    run("Report the site");
    expect(run("Report the rest", { JOB_STATUS: "cancelled" })).toBe(0);
    expect(lines("written")).toEqual([
      "site success 出ました",
      "nostr failure 取り消されたか、時間切れです",
      "zenn failure 取り消されたか、時間切れです",
    ]);
  });
});
