/**
 * The delivery of the public articles to Nostr and to Zenn. It keeps no record of what was
 * delivered: it reads what each place holds now, compares it with the public articles, and sends
 * only what differs, so that a run after a failure sends the rest.
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { decode } from "nostr-tools/nip19";
import { parseBunkerUrl } from "../../src/lib/nostr/bunker-url";
import { openNip46Session } from "../../src/lib/nostr/nip46-message";
import { parseRelayUrls } from "../../src/lib/nostr/nostr-relays";
import { NOSTR_NPUB } from "../../src/lib/profile-links";
import { type Article, readArticles } from "./articles";
import {
  deliverNostr,
  type NostrLimits,
  type NostrRead,
  readNostr,
  type Signer,
} from "./nostr";
import {
  type ConvertBody,
  desiredPosts,
  type NostrPlan,
  planNostr,
} from "./nostr-plan";
import { describe, oneLine, type Report, redactor } from "./report";
import {
  formatKnownSlugs,
  parseKnownSlugs,
  readHistorySlugs,
  unknownWithdrawals,
} from "./withdrawals";
import { deliverZenn, readZenn } from "./zenn";
import { desiredZennFiles, planZenn, type ZennPlan } from "./zenn-plan";

const ARTICLES_DIRECTORY = fileURLToPath(
  new URL("../../src/content/blog/", import.meta.url),
);

const USAGE =
  "使い方: bun run deliver check --history <clone> --known <file> | bun run deliver run --known <file>";

const NOT_CONFIGURED = "まだ設定されていません";

/**
 * Converts a body for Nostr. This passes the body as it is, HTML included. The converter that
 * removes the HTML, `convertToNostrMarkdown` of `src/lib/article/nostr-syntax.ts`, goes here.
 */
const convertForNostr: ConvertBody = (body) => ({ ok: true, markdown: body });

/** Environment variables of the command. An empty value is the same as one that is not set. */
export type DeliverEnv = {
  /** Bunker URL of the signer of the official account. It contains a secret. */
  NOSTR_BUNKER_URL?: string;
  /** Private key of this command as a NIP-46 client, in 64 lowercase hex digits. */
  NOSTR_CLIENT_KEY?: string;
  /** Relays that the author's relay list is read from, comma-separated. */
  NOSTR_INDEX_RELAYS?: string;
  /** GitHub token with read and write access to the contents of zenn-contents. */
  ZENN_GITHUB_TOKEN?: string;
};

/** What the command works on, which tests replace. */
export type DeliverOptions = {
  /** Directory of the public articles; `src/content/blog/` when not given. */
  articles?: string;
  /** The author's public key in bech32; the one of the site when not given. */
  npub?: string;
  convert?: ConvertBody;
  fetchImpl?: typeof fetch;
  limits?: NostrLimits;
  now?: () => Date;
  /** Takes each line of the log for people; stderr when not given. */
  log?: (line: string) => void;
};

/** `output` is one line of JSON for stdout, and `exitCode` is 1 when anything failed. */
export type CommandResult = { output: string; exitCode: 0 | 1 };

/** What {@link deliverCommand} does after its arguments and environment are read. */
type Context = Required<Omit<DeliverOptions, "fetchImpl" | "limits">> &
  Pick<DeliverOptions, "fetchImpl" | "limits"> & { env: DeliverEnv };

/** What a destination holds and what to change there; `failure` when it could not be read. */
type Prepared<T> =
  | { state: "unset" }
  | { state: "failed"; description: string }
  | ({ state: "ready"; withdrawn: string[] } & T);

type PreparedNostr = Prepared<{
  pubkey: string;
  plan: NostrPlan;
  failed: string[];
  unread: string[];
}>;

type PreparedZenn = Prepared<{
  token: string;
  commit: string;
  plan: ZennPlan;
  failed: string[];
}>;

function fail(...notes: Parameters<typeof describe>[0]): Report {
  return { ok: false, description: describe(notes) };
}

/**
 * Runs `check` or `run`.
 *
 * `check --history <clone> --known <file>` sends nothing. It writes the slugs that were ever in
 * the history of the clone to the file, and fails when Nostr or Zenn would withdraw an article
 * that is not among them. A place that cannot be read does not fail it, because the site can
 * still go out. Its output is `{"ok":…,"description":…}`.
 *
 * `run --known <file>` checks the same again and then delivers. When the check fails, neither
 * place is changed; otherwise each place is delivered whether the other fails or not. Its output
 * is `{"nostr":{"ok":…,"description":…},"zenn":{…}}`. A place whose variables are not set is
 * left out with `ok: true`.
 *
 * @param argv The arguments after the name of the script.
 * @param env The environment variables. Their values never appear in the output or the log.
 * @param options What to work on.
 * @returns The output and the exit code. It never throws.
 */
export async function deliverCommand(
  argv: string[],
  env: DeliverEnv,
  options: DeliverOptions = {},
): Promise<CommandResult> {
  const bunker = parseBunkerUrl(env.NOSTR_BUNKER_URL);
  const redact = redactor([
    env.NOSTR_BUNKER_URL,
    env.NOSTR_CLIENT_KEY,
    env.ZENN_GITHUB_TOKEN,
    bunker.ok ? bunker.secret : undefined,
  ]);
  const write =
    options.log ?? ((line: string) => process.stderr.write(`${line}\n`));
  const context: Context = {
    articles: ARTICLES_DIRECTORY,
    npub: NOSTR_NPUB,
    convert: convertForNostr,
    now: () => new Date(),
    ...options,
    log: (line) => write(redact(`deliver: ${oneLine(line)}`)),
    env,
  };
  const shown = ({ ok, description }: Report): Report => ({
    ok,
    description: redact(description),
  });
  const single = (report: Report): CommandResult => ({
    output: `${JSON.stringify(shown(report))}\n`,
    exitCode: report.ok ? 0 : 1,
  });
  const both = (nostr: Report, zenn: Report): CommandResult => ({
    output: `${JSON.stringify({ nostr: shown(nostr), zenn: shown(zenn) })}\n`,
    exitCode: nostr.ok && zenn.ok ? 0 : 1,
  });

  const args = readArguments(argv);
  if (args === null) {
    context.log(USAGE);
    const report = fail("コマンドの引数が違います");
    return argv[0] === "run" ? both(report, report) : single(report);
  }
  if (args.command === "check") {
    const report = await guard(context, () =>
      check(context, args.history, args.known),
    );
    context.log(report.description);
    return single(report);
  }
  let reports: { nostr: Report; zenn: Report } | undefined;
  const failure = await guard(context, async () => {
    const result = await run(context, args.known);
    if ("ok" in result) return result;
    reports = result;
    return { ok: true, description: "" };
  });
  if (reports === undefined) {
    context.log(failure.description);
    return both(failure, failure);
  }
  context.log(`Nostr: ${reports.nostr.description}`);
  context.log(`Zenn: ${reports.zenn.description}`);
  return both(reports.nostr, reports.zenn);
}

/** Reads the arguments, or returns `null` when they are not those of a command. */
function readArguments(
  argv: string[],
):
  | { command: "check"; history: string; known: string }
  | { command: "run"; known: string }
  | null {
  try {
    const { values, positionals } = parseArgs({
      args: argv,
      options: { history: { type: "string" }, known: { type: "string" } },
      allowPositionals: true,
    });
    const { history, known } = values;
    if (positionals.length !== 1 || !known) return null;
    if (positionals[0] === "check" && history) {
      return { command: "check", history, known };
    }
    if (positionals[0] === "run" && history === undefined) {
      return { command: "run", known };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Turns an unexpected error into a failure. Its message may repeat an article or a secret, so
 * only its name and where it came from are logged.
 */
async function guard(
  { log }: Context,
  work: () => Promise<Report>,
): Promise<Report> {
  try {
    return await work();
  } catch (error) {
    const name = error instanceof Error ? error.name : typeof error;
    log(`予期しないエラー: ${name}`);
    const stack = error instanceof Error ? (error.stack ?? "") : "";
    for (const line of stack.split("\n")) {
      if (/^\s+at .+:\d+:\d+\)?$/.test(line)) log(line.trim());
    }
    return fail(`予期しないエラーで止まりました（${name}）`);
  }
}

async function check(
  context: Context,
  history: string,
  knownFile: string,
): Promise<Report> {
  const read = await readHistorySlugs(history);
  if (!read.ok) return fail("原稿のリポジトリの履歴を読めません");
  try {
    await writeFile(knownFile, formatKnownSlugs(read.slugs));
  } catch {
    return fail("履歴に出てきた記事の一覧を書けません");
  }
  const articles = await loadArticles(context);
  if ("ok" in articles) return articles;
  const { nostr, zenn } = await prepare(context, articles);
  const refused = refuseUnknown(read.slugs, nostr, zenn);
  if (refused !== undefined) return refused;
  const withdrawn = new Set(
    [nostr, zenn].flatMap((place) =>
      place.state === "ready" ? place.withdrawn : [],
    ),
  );
  return {
    ok: true,
    description: describe([
      withdrawn.size > 0
        ? { label: "取り下げる記事", items: [...withdrawn].sort() }
        : "取り下げる記事はありません",
      ...unchecked("Nostr", nostr),
      ...unchecked("Zenn", zenn),
    ]),
  };
}

/** Tells that `check` did not look at a place, and why. */
function unchecked(name: string, place: PreparedNostr | PreparedZenn) {
  if (place.state === "ready") return [];
  return place.state === "unset"
    ? [`${name} は${NOT_CONFIGURED}`]
    : [`${name} は確かめられませんでした`];
}

/** Returns the results of both places, or one failure that stopped both. */
async function run(
  context: Context,
  knownFile: string,
): Promise<{ nostr: Report; zenn: Report } | Report> {
  let known: Set<string>;
  try {
    known = parseKnownSlugs(await readFile(knownFile, "utf8"));
  } catch {
    return fail("履歴に出てきた記事の一覧を読めません");
  }
  const articles = await loadArticles(context);
  if ("ok" in articles) return articles;
  const { nostr, zenn } = await prepare(context, articles);
  const refused = refuseUnknown(known, nostr, zenn);
  if (refused !== undefined) return refused;
  const [nostrReport, zennReport] = await Promise.all([
    guard(context, () => runNostr(context, nostr)),
    guard(context, () => runZenn(context, zenn)),
  ]);
  return { nostr: nostrReport, zenn: zennReport };
}

async function loadArticles(context: Context): Promise<Article[] | Report> {
  const read = await readArticles(context.articles);
  if (read.ok) return read.articles;
  return read.broken.length > 0
    ? fail({ label: "読めない記事", items: read.broken })
    : fail("公開中の記事のディレクトリがありません");
}

/** Fails when a place would withdraw an article that the repository never had. */
function refuseUnknown(
  known: ReadonlySet<string>,
  ...places: (PreparedNostr | PreparedZenn)[]
): Report | undefined {
  const unknown = unknownWithdrawals(
    places.flatMap((place) => (place.state === "ready" ? place.withdrawn : [])),
    known,
  );
  if (unknown.length === 0) return undefined;
  return fail("原稿の履歴に無い記事を消そうとしたので、止めました", {
    label: "記事",
    items: unknown,
  });
}

/** Reads both places and makes their plans. Nothing is sent. */
async function prepare(
  context: Context,
  articles: Article[],
): Promise<{ nostr: PreparedNostr; zenn: PreparedZenn }> {
  const description = "予期しないエラーで読めませんでした";
  let nostr: PreparedNostr = { state: "failed", description };
  let zenn: PreparedZenn = { state: "failed", description };
  await Promise.all([
    guard(context, async () => {
      nostr = await prepareNostr(context, articles);
      return { ok: true, description: "" };
    }),
    guard(context, async () => {
      zenn = await prepareZenn(context, articles);
      return { ok: true, description: "" };
    }),
  ]);
  return { nostr, zenn };
}

async function prepareNostr(
  context: Context,
  articles: Article[],
): Promise<PreparedNostr> {
  const { env, npub, convert, limits, now, log } = context;
  if (!env.NOSTR_BUNKER_URL?.trim() && !env.NOSTR_CLIENT_KEY?.trim()) {
    return { state: "unset" };
  }
  const decoded = decode(npub);
  if (decoded.type !== "npub") throw new TypeError("not an npub");
  const pubkey = decoded.data;
  const read: NostrRead = await readNostr({
    pubkey,
    indexRelays: parseRelayUrls(env.NOSTR_INDEX_RELAYS),
    limits,
    log,
  });
  if (!read.ok) return { state: "failed", description: read.description };
  const { posts, failed } = desiredPosts(articles, convert);
  const plan = planNostr({
    pubkey,
    posts,
    failed,
    states: read.states,
    now: now(),
  });
  return {
    state: "ready",
    withdrawn: plan.withdrawn,
    pubkey,
    plan,
    failed,
    unread: read.unread,
  };
}

async function runNostr(
  context: Context,
  place: PreparedNostr,
): Promise<Report> {
  if (place.state === "unset") return { ok: true, description: NOT_CONFIGURED };
  const signer = readSigner(context.env);
  if (typeof signer === "string") return fail(signer);
  if (place.state === "failed") return fail(place.description);
  const { limits, now, log } = context;
  return deliverNostr({ ...place, signer, limits, now, log });
}

/** Reads the settings of the signer, or tells what is wrong with them. */
function readSigner(env: DeliverEnv): Signer | string {
  const key = env.NOSTR_CLIENT_KEY?.trim();
  if (!env.NOSTR_BUNKER_URL?.trim()) {
    return "NOSTR_BUNKER_URL が設定されていません";
  }
  if (!key) return "NOSTR_CLIENT_KEY が設定されていません";
  const bunker = parseBunkerUrl(env.NOSTR_BUNKER_URL);
  if (!bunker.ok) return "NOSTR_BUNKER_URL の形が違います";
  const opened = openNip46Session(key, bunker.pubkey);
  if (!opened.ok) {
    return "NOSTR_CLIENT_KEY か NOSTR_BUNKER_URL の鍵の形が違います";
  }
  return { session: opened.session, bunker };
}

async function prepareZenn(
  context: Context,
  articles: Article[],
): Promise<PreparedZenn> {
  const token = context.env.ZENN_GITHUB_TOKEN?.trim();
  if (!token) return { state: "unset" };
  const { texts, failed } = desiredZennFiles(articles);
  const read = await readZenn(token, texts, context.fetchImpl);
  if (!read.ok) {
    context.log(read.message);
    return {
      state: "failed",
      description: "zenn-contents を読めず、Zenn に送れませんでした",
    };
  }
  const plan = planZenn({ texts, failed, files: read.files });
  return {
    state: "ready",
    withdrawn: plan.withdrawn,
    token,
    commit: read.commit,
    plan,
    failed,
  };
}

async function runZenn(context: Context, place: PreparedZenn): Promise<Report> {
  if (place.state === "unset") return { ok: true, description: NOT_CONFIGURED };
  if (place.state === "failed") return fail(place.description);
  return deliverZenn({ ...place, log: context.log }, context.fetchImpl);
}
