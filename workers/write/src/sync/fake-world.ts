/**
 * A world for the random test of the sync: devices with several pages, a clone that pushes, a
 * workflow, and a network and a storage that fail. The code under test is the real one; only what is
 * outside of it is played here. One seed always tells the same story.
 */

import { IDBFactory } from "fake-indexeddb";
import { isEmptyValue } from "../../../../src/lib/article/article-defaults";
import { listImageNames } from "../../../../src/lib/article/article-syntax";
import {
  getField,
  isPublished,
  normalizeArticleText,
  readArticle,
} from "../../../../src/lib/article/article-text";
import { FakeGitHub, fetchFrom, type Weather } from "./fake-github";
import { FakeScreen } from "./fake-page";
import { FakeStorage, type Handling } from "./fake-store";
import { openGitHub } from "./github";
import { openDatabase, resultOf, transact } from "./indexed-db";
import type {
  Clock,
  DeviceState,
  ReleaseKind,
  Store,
  StoredArticle,
} from "./ports";
import { DESTINATIONS } from "./publication";
import type { ReleaseView } from "./publish";
import { normalize } from "./settle";
import { isSameArticle, slugDay } from "./slug";
import { openStore } from "./store";
import type { SyncResult } from "./sync";
import { createWriter, type OpenRelease, type Writer } from "./writer";

/** Gives numbers from 0 to 1, the same for the same seed (mulberry32). */
function dice(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** How often the rare things happened, to know that the stories have them. */
export const NO_COUNTS = {
  copies: 0,
  held: 0,
  published: 0,
  /** First publications that put another day into the slug. */
  renamed: 0,
  /** Devices on which an open article went on under its new slug. */
  followed: 0,
  updated: 0,
  withdrawn: 0,
  moved: 0,
  turned: 0,
  checking: 0,
  refusedDeletes: 0,
  takeovers: 0,
  kills: 0,
  recreated: 0,
  putBack: 0,
  reverted: 0,
};

export type Counts = typeof NO_COUNTS;

export type Story = {
  /** What went wrong. Empty when every rule held. */
  problems: string[];
  /** What happened, a line for each step. */
  log: string[];
  counts: Counts;
};

/** A name that the clone gives to another image in each article. */
const PHOTO = "photo.png";
const PHOTO_LINE = `![](${PHOTO})`;
/** The line that breaks the frontmatter. */
const BROKEN = "@bad\n";
const DATABASE = "random-test";

// ---- The articles that people write ----

type Split = { yaml: string[]; body: string };

/** Splits an article whose frontmatter is sound. */
function split(text: string): Split | null {
  const [, yaml, body] = /^---\n([\s\S]*?\n)---\n([\s\S]*)$/.exec(text) ?? [];
  if (yaml === undefined || body === undefined) return null;
  if (yaml.includes(BROKEN)) return null;
  return { yaml: yaml.split("\n").slice(0, -1), body };
}

function join({ yaml, body }: Split): string {
  return `---\n${yaml.join("\n")}\n---\n${body}`;
}

function setLine(yaml: string[], name: string, value: string): void {
  const at = yaml.findIndex((line) => line.startsWith(`${name}:`));
  yaml.splice(at < 0 ? yaml.length : at, 1, `${name}: ${value}`);
}

const titleOf = (text: string) =>
  /^title: (.*?)(?:（控え）)?$/m.exec(text)?.[1];

/** Remembers what `read` makes of the texts, because the same ones are looked at in every step. */
function remembered<T>(read: (text: string) => T): (text: string) => T {
  const known = new Map<string, T>();
  return (text) => {
    const found = known.get(text);
    if (found !== undefined) return found;
    if (known.size > 5000) known.clear();
    const made = read(text);
    known.set(text, made);
    return made;
  };
}

const readLines = remembered((text) => {
  const lines = text.match(/^(?:t\d+|!\[\]\([0-9a-f]+\.png\))\r?$/gm) ?? [];
  // All of them: the title of an article that could not be made is added to the one before it.
  const titles = text.matchAll(/^title: (.*?)(?:（控え）)?\r?$/gm);
  return [...lines, ...[...titles].map(([, it]) => `title ${it}`)].map((line) =>
    line.trimEnd(),
  );
});

/** Everything in a text that must not get lost: the title, the paragraphs and the images. */
const linesOf = (text: string | null | undefined) =>
  text == null ? [] : readLines(text);

const mend = (text: string) =>
  text.replaceAll(BROKEN, "").replace(/^published: tru$/m, "published: true");

const readPublished = remembered(isPublished);

/** The day of `date` in the form of a slug, or `null` when there is none. */
const readDay = remembered((text) => {
  const date = getField(text, "date");
  return date instanceof Date ? slugDay(date.getTime()) : null;
});

const hasDate = (text: string) => !isEmptyValue(getField(text, "date"));

const isOut = (text: string | null | undefined) =>
  text != null && readPublished(text);

const without = (text: string, line: string) =>
  text.replace(
    new RegExp(`^${line.replace(/[()[\]!]/g, "\\$&")}$\n*`, "m"),
    "",
  );

// ---- The people and their devices ----

type Device = {
  name: string;
  storage: FakeStorage;
  /** Set when the device has the real store. */
  factory: IDBFactory | null;
  database: IDBDatabase | null;
  pages: Page[];
  /** The page that writes. */
  owner: Page | null;
  /** A line that was cut from an article and is not pasted yet. */
  clipboard: string | null;
  /** The lines that could be seen on the device after the last step, and by which page. */
  seen: { page: Page | null; lines: Set<string> };
};

/** A button, as the author meant it. */
type Press = {
  device: string;
  page: string;
  slug: string;
  kind: ReleaseKind;
  /** Whether the article looked published when the button was pressed. */
  wasOut: boolean;
  tick: number;
  view: ReleaseView;
  /** The commit of the device when the dialog was shown. */
  at: string | null;
};

type Page = {
  name: string;
  device: Device;
  screen: FakeScreen;
  /** Makes another writer for the screen. */
  openWriter: () => Writer;
  writer: Writer;
  handling: Handling;
  alive: boolean;
  /** The requests, transactions and timers that wait for their turn. */
  gates: (() => void)[];
  /** The sync or the button that is being carried out. */
  busy: "sync" | "prepare" | "commit" | null;
  /** How many operations of the author have not ended, such as opening an article. */
  editing: number;
  /** The texts of articles that are being made or deleted, which may be lost when the page dies. */
  atRisk: Set<string>;
  /** Whether the author wants to delete the open article after a button without an answer. */
  regrets: boolean;
  /** The lines that were moved here, and may not be stored in their new place yet. */
  pasted: Set<string>;
  dialog: { release: OpenRelease; press: Press } | null;
  recreated: boolean;
};

export type WorldOptions = {
  /** Uses the real `store.ts` on a stand-in for IndexedDB. */
  realStore?: boolean;
  /** Uses the real `github.ts` on a stand-in for `fetch`. */
  realGitHub?: boolean;
};

/** Tells one story and checks the rules in it. */
export async function runWorld(
  seed: number,
  { realStore = false, realGitHub = false }: WorldOptions = {},
): Promise<Story> {
  const roll = dice(seed);
  const chance = (probability: number) => roll() < probability;
  const pick = <T>(items: readonly T[]): T =>
    items[Math.floor(roll() * items.length)] as T;

  const log: string[] = [];
  const problems: string[] = [];
  const counts: Counts = { ...NO_COUNTS };
  const note = (...words: unknown[]) => log.push(words.join(" "));
  const fail = (problem: string) => {
    note("!!", problem);
    problems.push(problem);
  };

  let count = 0;
  const next = () => ++count;
  let time = Date.UTC(2026, 0, 1);
  let tick = 0;
  /** The end of the story: everything works, and nothing waits. */
  let quiet = false;

  // Each story has its own kind of trouble.
  const focus = chance(0.5);
  const breaks = chance(0.5);
  const rewrites = chance(0.1);
  /** Whether the repository is made anew once in the story. */
  let remakes = chance(0.08) && !rewrites;
  const hasGaps = rewrites || remakes;
  const slowStore = chance(0.3) && !realStore;
  const fullStore = chance(0.1) && !realStore;
  const stale = chance(0.3) ? 0.5 : 0.12;
  /** How many of the requests and transactions are over before anything else happens. */
  const pace = pick([0, 0.6, 0.8, 0.9]);

  const github = new FakeGitHub();
  github.now = () => time;

  // ---- What must hold ----

  const typed = new Set<string>();
  const dropped = new Set<string>();
  /** The lines that were cut to be pasted elsewhere. Another device sees that in two steps. */
  const moved = new Set<string>();
  const actors = new Set<string>();
  /** The published articles, as a button or the clone has put them out. */
  const allowed = new Map<string, string>();
  const withdrawn = new Map<string, string>();
  const deletedAt = new Map<string, number>();
  const presses: Press[] = [];
  /** What each copy was made from. */
  const origins = new Map<string, string>();
  /** The slugs that articles had before, by those that they got. */
  const formerSlugs = new Map<string, string>();
  /** The slugs under which an article has been out. They never change. */
  const outOnce = new Set<string>();
  /** The slugs of the articles that the clone has deleted. */
  const deletedOnce = new Set<string>();
  const wasDeleted = (slug: string) =>
    [...deletedOnce].some((it) => isSameArticle(it, slug));
  const heldOnce = new Set<string>();

  const type = (line: string) => {
    typed.add(line);
    return line;
  };
  const drop = (text: string | null | undefined) => {
    for (const line of linesOf(text)) dropped.add(line);
  };
  const path = (slug: string, name = "index.md") => `articles/${slug}/${name}`;

  /** Takes what the clone has done to an article for the wish of the author. */
  function byClone(slug: string): void {
    const text = github.articles().get(slug);
    if (text !== undefined && isOut(text)) {
      allowed.set(slug, text);
      outOnce.add(slug);
    } else if (allowed.delete(slug)) withdrawn.set(slug, github.main);
  }

  function checkCommit(commit: string): void {
    const {
      message = "",
      parent,
      author = "",
    } = github.commits.get(commit) ?? {};
    if (message === "vim\n") return;
    const before = github.treeOf(parent ?? "");
    const after = github.treeOf(commit);
    const slugs = new Set(
      [...before.keys(), ...after.keys()]
        .filter((it) => before.get(it)?.sha !== after.get(it)?.sha)
        .map((it) => it.split("/")[1] ?? ""),
    );
    if (message === "rerun\n") {
      if (slugs.size > 0) fail("a rerun changed something");
      return;
    }
    const slug = message.split("\n")[0] ?? "";
    const isButton = message === `${slug}\n`;
    const isAbout = (it: string) =>
      isButton ? isSameArticle(it, slug) : it === slug;
    if (!slugs.has(slug) || ![...slugs].every(isAbout)) {
      fail("a commit is not about its article alone");
    }
    if (message === `${slug}\n\n[skip ci]\n`) return;
    if (message !== `${slug}\n`) fail("a commit has another message");

    const text = github.read(path(slug), commit) ?? "";
    const undated = (it: string) => it.replace(/^date: .*\n/m, "");
    const press = presses.findLast(
      (it) =>
        it.page === author &&
        isSameArticle(it.slug, slug) &&
        undated(it.view.after) === undated(text),
    );
    if (press === undefined) {
      fail("not what the dialog showed");
      return;
    }
    const { kind, device, at, wasOut } = press;
    note("   ", kind, slug, "by", device);
    if (kind === "withdraw") {
      if (isOut(text)) fail("withdrawn, but still out");
      if (allowed.delete(slug)) withdrawn.set(slug, commit);
      counts.withdrawn++;
      return;
    }
    if (!isOut(text)) fail("published, but not out");
    if (wasOut && !isOut(github.read(path(slug), parent ?? ""))) {
      fail("an update put a withdrawn article out again");
    }
    const taken = withdrawn.get(slug);
    if (taken !== undefined && !github.contains(at ?? "", taken)) {
      fail("a withdrawn article came back");
    }
    if (press.slug !== slug) checkRenamed(press.slug, slug, commit);
    const old = github.read(path(press.slug), parent ?? "") ?? "";
    const datedSlug = `${readDay(text)}${slug.slice(8)}`;
    if (
      slug !== datedSlug &&
      !outOnce.has(slug) &&
      !hasDate(old) &&
      !github.articles(parent ?? "").has(datedSlug)
    ) {
      fail("the slug does not have the day on which it went out");
    }
    if ((deletedAt.get(`${device} ${press.slug}`) ?? 0) > press.tick) {
      fail("it came out after the author had deleted it");
    }
    if (listImageNames(text).some((name) => !after.has(path(slug, name)))) {
      fail("published without its image");
    }
    if (allowed.has(slug)) counts.updated++;
    else counts.published++;
    allowed.set(slug, text);
    outOnce.add(slug);
  }

  /** Checks a commit of a button that gives an article another slug. */
  function checkRenamed(former: string, slug: string, commit: string): void {
    note("    renamed from", former);
    counts.renamed++;
    formerSlugs.set(slug, former);
    if (outOnce.has(former)) fail("renamed after it had been out");
    if (!isSameArticle(former, slug)) fail("renamed to another article");
    const { parent } = github.commits.get(commit) ?? {};
    const before = github.treeOf(parent ?? "");
    const after = github.treeOf(commit);
    for (const [at, { sha }] of before) {
      if (!at.startsWith(path(former, ""))) continue;
      if (after.has(at)) fail("a file stayed under the old slug");
      const name = at.slice(path(former, "").length);
      if (name !== "index.md" && after.get(path(slug, name))?.sha !== sha) {
        fail("a file did not come along");
      }
    }
  }

  github.onMove = (from, to) => {
    const commits: string[] = [];
    for (let at = to; at !== from; ) {
      commits.unshift(at);
      at = github.commits.get(at)?.parent ?? from;
    }
    for (const commit of commits) checkCommit(commit);
  };

  function checkPublished(): void {
    const articles = github.articles();
    for (const [slug, text] of articles) {
      const expected = allowed.get(slug);
      if (isOut(text) && expected !== text) fail("out without the button");
      if (!isOut(text) && expected !== undefined) {
        fail("withdrawn without the button");
      }
    }
    for (const slug of allowed.keys()) {
      if (!articles.has(slug)) fail("deleted without the button");
    }
  }

  // ---- The devices ----

  /** How often the storage was called. */
  let calls = 0;
  let active = 0;

  /** Counts the work in the real storage that is going on, which takes its own time. */
  async function counted<T>(work: Promise<T>): Promise<T> {
    active++;
    try {
      return await work;
    } finally {
      active--;
    }
  }

  function track(store: Store, isReal: boolean): Store {
    const tracked = Object.entries(store).map(([name, run]) => [
      name,
      (...given: unknown[]) => {
        calls++;
        const work = (run as (...it: unknown[]) => Promise<unknown>)(...given);
        return isReal ? counted(work) : work;
      },
    ]);
    return Object.fromEntries(tracked);
  }

  /** Lets everything run that does not wait for its turn. */
  async function rest(): Promise<void> {
    do {
      await new Promise((resolve) => setImmediate(resolve));
    } while (active > 0);
  }

  type Contents = Pick<DeviceState, "articles" | "at" | "sending">;

  /** Reads the real storage without the code under test. */
  async function readDatabase(device: Device): Promise<Contents> {
    const { factory } = device;
    if (factory === null) return device.storage.contents;
    device.database ??= await openDatabase(factory, DATABASE, 1, () => {});
    const stores = ["device", "articles"];
    return transact(device.database, stores, "readonly", async (all) => {
      const articles: StoredArticle[] = await resultOf(
        all.objectStore("articles").getAll(),
      );
      const { at, sending } = await resultOf(
        all.objectStore("device").get("device"),
      );
      const bySlug = new Map(articles.map((it) => [it.slug, it]));
      return { articles: bySlug, at, sending };
    });
  }

  const contentsOf = (device: Device) => counted(readDatabase(device));

  function openPage(device: Device): Page {
    const name = `${device.name}${"'".repeat(device.pages.length)}`;
    const gates: Page["gates"] = [];
    const turn = () =>
      new Promise<void>((resolve) => {
        if (quiet || chance(pace)) resolve();
        else if (page.alive) gates.push(resolve);
      });
    const clock: Clock = {
      now: () => time,
      after(ms, callback) {
        // The notices to the listeners do not matter here.
        if (ms === 50) return () => {};
        let cancelled = false;
        void turn().then(() => {
          if (!cancelled) callback();
        });
        return () => {
          cancelled = true;
        };
      },
      newId: () => `page${next()}`,
      newSlug: () => `${slugDay(time)}-${String(next()).padStart(6, "0")}`,
    };
    const handling: Handling = {
      turn: () => (slowStore ? turn() : Promise.resolve()),
      fails() {
        if (quiet || !fullStore || !chance(0.05)) return null;
        note("    no room");
        return "full";
      },
    };
    const weather: Weather = {
      turn,
      chance: (probability) => !quiet && chance(probability),
      stale,
    };
    const screen = new FakeScreen((reason) => {
      if (reason === "copied") note("    the screen of", name, "is a copy now");
      if (reason === "restored") counts.putBack++;
      if (reason === "renamed") counts.followed++;
      const former = screen.previous?.slug ?? "";
      if (reason === "deleted" && !hasGaps) {
        for (const [slug, it] of formerSlugs) {
          if (it !== former || wasDeleted(slug)) continue;
          if (!github.articles().has(slug)) continue;
          fail(`${slug} was taken for deleted`);
        }
      }
    }, fail);
    const connected = github.connect(weather, name);
    const openWriter = () =>
      createWriter({
        github: realGitHub
          ? openGitHub({
              token: "t0ken",
              repository: "o/r",
              clock: { now: clock.now, after: () => () => {} },
              fetch: fetchFrom(connected, "o/r"),
            })
          : connected,
        store: device.factory
          ? track(openStore({ name: DATABASE, factory: device.factory }), true)
          : track(device.storage.connect(handling), false),
        screen,
        clock,
      });
    const page: Page = {
      name,
      device,
      screen,
      openWriter,
      writer: openWriter(),
      handling,
      gates,
      alive: true,
      busy: null,
      editing: 0,
      atRisk: new Set(),
      regrets: false,
      pasted: new Set(),
      dialog: null,
      recreated: false,
    };
    device.pages.push(page);
    return page;
  }

  /** Carries out an operation of the author, as far as nothing has to wait. */
  async function act<T>(
    page: Page,
    work: Promise<T>,
    ended: (value: T) => void = () => {},
    isHashing = false,
  ): Promise<void> {
    page.editing++;
    const before = calls;
    let isOver = false;
    void work.then((value) => {
      page.editing--;
      isOver = true;
      if (page.alive) ended(value);
    });
    await rest();
    // The hash of an image is made outside of this thread, and the story must not go on before.
    while (isHashing && !isOver && calls === before) await rest();
    if (isHashing) await rest();
  }

  async function take(page: Page): Promise<void> {
    const { device, screen, writer } = page;
    await act(page, writer.take(), (taken) => {
      if (taken.ok) device.owner = page;
    });
    if (screen.open === null && !page.editing) await openAny(page);
  }

  /** Another writer takes the screen over. A sync of the old one may still be running. */
  async function renew(page: Page): Promise<void> {
    note(page.name, "gets another writer");
    const renewed = page.writer.close().then(() => {
      if (!page.alive) return null;
      page.writer = page.openWriter();
      return page.writer.take();
    });
    await act(page, renewed, (taken) => {
      if (taken?.ok) page.device.owner = page;
    });
  }

  async function openAny(page: Page): Promise<void> {
    const articles = page.writer.overview().articles;
    if (articles.length === 0) return;
    await act(page, page.writer.open(pick(articles).slug));
  }

  const save = (page: Page) => act(page, page.writer.save());

  /** The page dies. What was not saved is lost, and everything else must still be there. */
  async function kill(page: Page): Promise<void> {
    const { device, screen } = page;
    note(page.name, "is killed");
    counts.kills++;
    page.alive = false;
    page.gates.length = 0;
    device.storage.abandon(page.handling, chance(0.5));
    const { articles, sending } = await contentsOf(device);
    const had = new Set<string>();
    const keep = (text: string | null | undefined) => {
      for (const line of linesOf(text)) had.add(line);
    };
    for (const { text } of articles.values()) keep(text);
    const lose = (text: string | null | undefined) => {
      for (const line of linesOf(text)) if (!had.has(line)) dropped.add(line);
    };
    for (const line of page.pasted) if (!had.has(line)) dropped.add(line);
    // An article that was just deleted can still be in what is being sent.
    for (const text of page.atRisk) lose(text);
    for (const { held } of articles.values()) keep(held?.sent);
    for (const { sent, copy } of sending?.articles ?? []) {
      keep(sent);
      keep(copy?.text);
    }
    // A text that has been sent must be on the device too.
    for (const text of github.articles().values()) keep(text);
    lose(screen.open?.text);
    // The transaction that opens another article also writes the text of the one before.
    if (page.editing) lose(screen.previous?.text);
    dropClipboard(device);
    device.pages.splice(device.pages.indexOf(page), 1);
    device.owner = null;
    await take(openPage(device));
  }

  function dropClipboard(device: Device): void {
    if (device.clipboard !== null) dropped.add(device.clipboard);
    device.clipboard = null;
  }

  /** Lets one of the waiting requests, transactions or timers of a page go on. */
  async function advance(page: Page): Promise<void> {
    if (page.busy !== null && chance(0.008)) return kill(page);
    page.gates.splice(Math.floor(roll() * page.gates.length), 1)[0]?.();
    await rest();
  }

  // ---- What people do ----

  function mutate(text: string, who: string): string {
    const isClone = who === "vim";
    const lines = text.replaceAll("\r\n", "\n");
    const parts = split(lines);
    actors.add(who);
    if (parts === null) {
      const raw = roll();
      if (!isClone && raw < 0.3) {
        note("   ", who, "mends the frontmatter");
        return lines.replace(BROKEN, "");
      }
      if (!isClone && raw < 0.5) {
        note("   ", who, "is at the line published in the raw text");
        return /^published: true$/m.test(lines)
          ? lines.replace(/^published: true$/m, "published: tru")
          : lines.replace(/^published: tru$/m, "published: true");
      }
      const line = type(`t${next()}`);
      note("   ", who, "types in the raw text", line);
      return `${lines.replace(/\n*$/, "\n\n")}${line}\n`;
    }
    const { yaml } = parts;
    const body = parts.body
      .split("\n\n")
      .map((it) => it.replace(/^\n+|\n+$/g, ""))
      .filter(Boolean);
    const kind = roll();
    if (isClone && chance(0.12)) {
      const on = !isOut(lines);
      setLine(yaml, "published", String(on));
      if (on && !/^date: /m.test(lines)) {
        setLine(yaml, "date", new Date(time).toISOString());
      }
      note("    vim sets published", on);
    } else if (kind < 0.12) {
      const field = pick(["title", "tags", "emoji"]);
      if (field === "title") {
        dropped.add(`title ${titleOf(lines)}`);
        setLine(yaml, "title", type(`title v${next()}`).slice(6));
      } else if (field === "tags") {
        setLine(yaml, "tags", pick(["[技術]", "[日記]", "[技術, 日記]"]));
      } else {
        setLine(yaml, "emoji", pick(["🎬", "💻", "📔", "🐈"]));
      }
      note("   ", who, "sets", field);
    } else if (kind < 0.62 || body.length === 0) {
      const line = type(`t${next()}`);
      body.splice(Math.floor(roll() * (body.length + 1)), 0, line);
      note("   ", who, "types", line);
    } else {
      const at = Math.floor(roll() * body.length);
      const old = body[at] ?? "";
      const isImage = old.startsWith("!");
      if (kind < 0.82 && !isImage) {
        const line = type(`t${next()}`);
        body[at] = line;
        dropped.add(old);
        note("   ", who, "rewrites", old, "as", line);
      } else if (kind >= 0.82) {
        body.splice(at, 1);
        dropped.add(old);
        note("   ", who, "deletes", old);
      }
    }
    const end = chance(0.5) ? "\n" : "";
    return join({ yaml, body: `\n${body.join("\n\n")}${end}` });
  }

  async function pasteImage(page: Page): Promise<void> {
    const id = next();
    const bytes = new TextEncoder().encode(`\x89PNG\r\n\x1a\n${id}`);
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    type Added = Awaited<ReturnType<Writer["addImage"]>>;
    const paste = (added: Added) => {
      if (!added.ok || page.screen.open === null) return;
      actors.add(page.name);
      const line = type(`![](${added.name})`);
      note(page.name, "pastes", line);
      page.screen.type((text) => `${text.replace(/\n*$/, "\n\n")}${line}\n`);
    };
    await act(page, page.writer.addImage(bytes), paste, true);
  }

  /** Cuts a paragraph from the open article, or pastes the one that was cut before. */
  function movePage(page: Page): void {
    const { device, screen } = page;
    if (screen.open === null || split(screen.open.text) === null) return;
    const line = device.clipboard;
    if (line !== null) {
      note(page.name, "puts", line, "into", screen.open.slug);
      page.screen.type((text) => `${text.replace(/\n*$/, "\n\n")}${line}\n`);
      page.pasted.add(line);
      device.clipboard = null;
      return;
    }
    const lines = screen.open.text.match(/^(?:t\d+|!\[\]\(.*\))$/gm) ?? [];
    if (lines.length === 0) return;
    const cut = pick(lines);
    note(page.name, "cuts", cut, "from", screen.open.slug);
    actors.add(page.name);
    page.screen.type((text) => without(text, cut));
    device.clipboard = cut;
    moved.add(cut);
  }

  function newText(): string {
    const title = type(`title a${next()}`).slice(6);
    return `---\ntitle: ${title}\ntags: [日記]\n---\n\n`;
  }

  function sync(page: Page, work = page.writer.sync()): void {
    note(page.name, "syncs");
    page.busy = "sync";
    void work.then((result) => {
      if (page.busy === "sync") page.busy = null;
      if (page.alive) noteSync(page, result);
    });
  }

  function noteSync(page: Page, result: SyncResult | null): void {
    const problem =
      result?.kind === "failed" ? JSON.stringify(result.problem) : "";
    const { slug, kind, out } = result?.released ?? {};
    note(page.name, "sync:", result?.kind, problem);
    if (slug) note(page.name, kind, slug, out ? "is out" : "did not get out");
    page.recreated = result?.kind === "recreated";
    if (page.recreated) counts.recreated++;
  }

  const stateOf = (page: Page, slug: string | undefined) =>
    page.writer.overview().articles.find((it) => it.slug === slug);

  function prepare(page: Page, kind: ReleaseKind): void {
    const slug = page.screen.open?.slug;
    if (slug === undefined) return;
    const wasOut = (stateOf(page, slug)?.state ?? "draft") !== "draft";
    const pressed = tick;
    note(page.name, "presses", kind, "of", slug);
    page.busy = "prepare";
    void page.writer.prepareRelease(kind).then(async (prepared) => {
      page.busy = null;
      if (!prepared.ok) {
        const { stop } = prepared;
        note(page.name, "stopped:", JSON.stringify(stop).slice(0, 200));
        if (stop.reason === "turned") counts.turned++;
        if (stop.reason === "problems" && kind === "withdraw") {
          fail("an article cannot be withdrawn");
        }
        return;
      }
      const { release } = prepared;
      const { view } = release;
      const names = { device: page.device.name, page: page.name };
      const press = { ...names, slug, kind, wasOut, view };
      const { at } = await contentsOf(page.device);
      page.dialog = { release, press: { ...press, tick: pressed, at } };
    });
  }

  function confirm(page: Page): void {
    if (page.dialog === null) return;
    const { release, press } = page.dialog;
    page.dialog = null;
    page.busy = "commit";
    note(page.name, "confirms", press.kind, press.slug);
    presses.push({ ...press, view: release.view });
    void release.commit().then((result) => {
      page.busy = null;
      const stop = result.kind === "stopped" ? result.stop.reason : "";
      note(page.name, press.kind, press.slug, "=", result.kind, stop);
      if (stop === "moved") counts.moved++;
      if (result.kind === "checking") {
        counts.checking++;
        page.regrets = chance(0.5);
      }
    });
  }

  async function endComposition(page: Page): Promise<void> {
    page.screen.composing = false;
    note(page.name, "composing: false");
    await act(page, page.writer.compositionEnded());
  }

  async function inDialog(page: Page): Promise<void> {
    if (page.dialog === null) return;
    if (chance(0.02)) return kill(page);
    const { release } = page.dialog;
    if (chance(0.1)) {
      note(page.name, "cancels");
      page.dialog = null;
      release.cancel();
      return;
    }
    if (release.view.kind === "publish" && chance(0.1)) {
      note(page.name, "switches Zenn");
      page.screen.type((text) => {
        const parts = split(text);
        if (parts === null) return text;
        setLine(parts.yaml, "zenn", String(chance(0.7)));
        return join(parts);
      });
      release.recheck();
      return;
    }
    if (chance(0.7)) confirm(page);
    await rest();
  }

  async function remove(page: Page): Promise<void> {
    const { open } = page.screen;
    if (open === null) return;
    const { slug } = open;
    note(page.name, "deletes", slug);
    page.atRisk.add(open.text);
    await act(page, page.writer.remove(slug), (removed) => {
      page.atRisk.delete(open.text);
      if (!removed.ok) {
        note(page.name, "cannot delete:", removed.reason);
        if (removed.reason === "checking") counts.refusedDeletes++;
        return;
      }
      drop(open.text);
      deletedAt.set(`${page.device.name} ${slug}`, ++tick);
    });
  }

  async function revert(page: Page): Promise<void> {
    const { open } = page.screen;
    if (open === null || stateOf(page, open.slug)?.state !== "edited") return;
    note(page.name, "goes back to what is out in", open.slug);
    page.atRisk.add(open.text);
    await act(page, page.writer.revert(open.slug), (reverted) => {
      page.atRisk.delete(open.text);
      if (!reverted.ok) return;
      counts.reverted++;
      const left = new Set(linesOf(stateOf(page, open.slug)?.text));
      for (const line of linesOf(open.text)) {
        if (!left.has(line)) dropped.add(line);
      }
    });
  }

  function vim(): void {
    const articles = github.articles();
    if (articles.size === 0) return;
    const slug = pick([...articles.keys()]);
    const text = articles.get(slug) ?? "";
    const { parent = null } = github.commits.get(github.main) ?? {};
    if (rewrites && parent !== null && chance(0.3)) {
      note("vim amends", slug);
      const old = github.main;
      const files = [...github.treeOf()].map(([at, { sha }]) => ({
        path: at,
        content: github.blobs.get(sha) ?? "",
      }));
      const gone = [...github.treeOf(parent).keys()].map((at) => ({
        path: at,
        content: null,
      }));
      const mine = { path: path(slug), content: mutate(text, "vim") };
      const changes = [...gone, ...files, mine];
      github.force(github.write(parent, changes, "vim\n"));
      for (const [it, commit] of withdrawn) {
        if (commit === old) withdrawn.set(it, github.main);
      }
      byClone(slug);
      return;
    }
    note("vim in", slug);
    const isDraft = !outOnce.has(slug) && !isOut(text);
    const renamed = `${slugDay(time)}${slug.slice(8)}`;
    actors.add("vim");
    if (breaks && chance(0.35)) {
      const lines = text.replaceAll("\r\n", "\n");
      const isSound = !lines.includes(BROKEN);
      const content = isSound
        ? lines.replace(/^---\n/, `---\n${BROKEN}`)
        : lines.replace(BROKEN, "");
      note("    vim", isSound ? "breaks" : "mends", "the frontmatter");
      github.push([{ path: path(slug), content }]);
    } else if (chance(focus ? 0.4 : 0.08)) {
      note("    vim deletes it");
      drop(text);
      // A device that has changes brings it back, and may not have heard of what it was before.
      outOnce.delete(slug);
      deletedOnce.add(slug);
      const files = [...github.treeOf().keys()].filter((it) =>
        it.startsWith(path(slug, "")),
      );
      github.push(files.map((it) => ({ path: it, content: null })));
    } else if (chance(0.06) && isDraft && !github.articles().has(renamed)) {
      note("    vim renames it to", renamed);
      const files = [...github.treeOf()].filter(([at]) =>
        at.startsWith(path(slug, "")),
      );
      formerSlugs.set(renamed, slug);
      github.push(
        files.flatMap(([at, { sha }]) => [
          { path: at, content: null },
          {
            path: at.replace(slug, renamed),
            content: github.blobs.get(sha) ?? "",
          },
        ]),
      );
    } else if (chance(0.06)) {
      note("    vim writes CRLF");
      const content = text.replace(/\r?\n/g, "\r\n");
      github.push([{ path: path(slug), content }]);
    } else if (chance(0.15) && split(text) !== null) {
      note("    vim adds a photo");
      const photo = `\x89PNG\r\n\x1a\nphoto of ${slug}`;
      const content = text.includes(PHOTO_LINE)
        ? text
        : `${text.replace(/\n*$/, "\n\n")}${PHOTO_LINE}\n`;
      github.push([
        { path: path(slug, PHOTO), content: photo },
        { path: path(slug), content },
      ]);
    } else {
      github.push([{ path: path(slug), content: mutate(text, "vim") }]);
    }
    byClone(slug);
  }

  /** The author deletes the repository and pushes a clone, or nothing, to a new one. */
  async function remake(): Promise<void> {
    remakes = false;
    const keepsFiles = chance(0.5);
    note(
      "the repository is made anew",
      keepsFiles ? "with" : "without",
      "files",
    );
    if (!keepsFiles) {
      // What is on no device is gone.
      const left = new Set<string>();
      for (const device of devices) {
        const { articles } = await contentsOf(device);
        for (const { text, held } of articles.values()) {
          for (const line of linesOf(text)) left.add(line);
          for (const line of linesOf(held?.sent)) left.add(line);
        }
      }
      for (const text of github.articles().values()) {
        for (const line of linesOf(text))
          if (!left.has(line)) dropped.add(line);
      }
      allowed.clear();
      outOnce.clear();
    }
    withdrawn.clear();
    github.remake(keepsFiles);
  }

  async function startOver(page: Page): Promise<SyncResult | null> {
    const choice = chance(0.5) ? "send_mine" : "follow_github";
    note(page.name, "starts over:", choice);
    if (choice === "follow_github") {
      // The author gives up what the new repository does not have, except for articles with unsent
      // changes. Until then, a change can be taken back.
      const { articles } = await contentsOf(page.device);
      for (const { base, held } of articles.values()) {
        drop(base);
        drop(held?.base);
      }
    }
    return page.writer.startOver(choice);
  }

  /** The workflow: it writes its statuses to the newest commit without `[skip ci]`. */
  function workflow(state: "pending" | "success"): string | null {
    for (let at: string | null = github.main; at !== null; ) {
      const commit = github.commits.get(at);
      if (commit === undefined) return null;
      if (!commit.message.includes("[skip ci]")) {
        for (const context of DESTINATIONS) {
          const status = { context, state, description: "" };
          github.setStatus(at, { ...status, date: time });
        }
        return at;
      }
      at = commit.parent;
    }
    return null;
  }

  // ---- The story ----

  const devices = ["phone", "pc", "ipad"].map((name): Device => {
    const device: Device = {
      name,
      storage: new FakeStorage(),
      factory: realStore ? new IDBFactory() : null,
      database: null,
      pages: [],
      owner: null,
      clipboard: null,
      seen: { page: null, lines: new Set() },
    };
    return device;
  });

  /** Writes down what each copy is a copy of. A device can lose that when it is interrupted. */
  function noteOrigins({ articles, sending }: Contents): void {
    for (const { slug, copy } of sending?.articles ?? []) {
      if (copy !== null) origins.set(copy.slug, slug);
    }
    for (const { slug, copyOf } of articles.values()) {
      if (copyOf !== null) origins.set(slug, copyOf);
    }
  }

  /** Checks that nothing disappears from a device that nobody has deleted. */
  async function checkSeen(device: Device): Promise<void> {
    if (device.storage.isBusy) return;
    const contents = await contentsOf(device);
    noteOrigins(contents);
    const lines = new Set<string>();
    const open = device.owner?.screen.open ?? null;
    for (const { slug, text, held } of contents.articles.values()) {
      const wait = held && `${device.name} ${slug} ${held.sent}`;
      if (wait !== null && !heldOnce.has(wait)) {
        heldOnce.add(wait);
        counts.held++;
      }
      const shown = open?.slug === slug ? open.text : text;
      for (const line of linesOf(shown)) lines.add(line);
    }
    const { seen, owner } = device;
    if (seen.page === owner && !hasGaps) {
      for (const line of seen.lines) {
        if (!lines.has(line) && !dropped.has(line) && !moved.has(line)) {
          fail(`${device.name} lost ${line}`);
        }
      }
    }
    device.seen = { page: owner, lines };
  }

  async function step(): Promise<void> {
    tick++;
    time += Math.floor(roll() * 60_000);
    // The author comes back on another day. A dialog can be open over midnight.
    if (chance(0.04)) time += Math.floor(roll() * 48 * 60 * 60_000);
    if (remakes && chance(0.05)) return remake();
    if (focus && breaks && chance(0.05)) return vim();
    const device = pick(focus ? devices.slice(0, 2) : devices);
    let kind = roll();
    let page = device.owner;
    if (page === null) {
      const last = device.pages.at(-1);
      if (last !== undefined && last.gates.length > 0) await advance(last);
      else if (last !== undefined) await take(last);
      return;
    }
    const isEmpty = page.screen.open === null;
    if (focus) {
      if ((kind >= 0.3 && kind < 0.34) || (isEmpty && kind < 0.5)) {
        if (isEmpty && !page.editing) await openAny(page);
        if (page.writer.overview().articles.length > 0) return;
        kind = 0.75;
      } else if (kind >= 0.64 && kind < 0.67) {
        kind = chance(0.6) ? 0.86 : chance(0.5) ? 0.58 : 0.92;
      }
    }
    if (page.busy !== null && page.screen.composing && chance(0.08)) {
      // A tap on a button often ends the conversion.
      return endComposition(page);
    }
    if (page.dialog !== null && kind < 0.67) return inDialog(page);
    if (page.busy === "prepare" && kind < 0.7 && chance(0.85)) {
      return advance(page);
    }
    if (page.busy === "commit" && kind < 0.5) return advance(page);
    if (chance(0.06)) page = pick(device.pages);
    const { screen, writer } = page;
    // Now and then something is done before the last operation has ended.
    const isFree = (page.editing === 0 || chance(0.1)) && page.dialog === null;
    // The author does not wait for a sync that started by itself.
    const isIdle = page.busy === null || page.busy === "sync";
    if (page.regrets && isFree) {
      page.regrets = false;
      return remove(page);
    }

    if (kind < 0.3) {
      for (const it of [...device.pages]) {
        for (let more = roll() * 5; more > 1; more--) {
          if (it.alive && it.gates.length > 0) await advance(it);
        }
      }
    } else if (kind < 0.34 || (isEmpty && kind < 0.5)) {
      if (!isFree) return;
      note(page.name, "makes an article");
      const text = newText();
      page.atRisk.add(text);
      await act(page, writer.create(text), (made) => {
        page.atRisk.delete(text);
        if (!made.ok) drop(text);
      });
    } else if (kind < 0.54) {
      if (screen.open === null || !isFree) return;
      note(page.name, "in", screen.open.slug);
      page.screen.type((text) => mutate(text, page.name));
      if (chance(0.2)) writer.typed();
      if (chance(0.6)) await save(page);
    } else if (kind < 0.55) {
      if (isFree) movePage(page);
    } else if (kind < 0.58) {
      if (screen.open === null || page.dialog !== null) return;
      if (screen.composing) return endComposition(page);
      screen.composing = true;
      note(page.name, "composing: true");
    } else if (kind < 0.61) {
      if (screen.open === null || !isFree) return;
      await pasteImage(page);
      if (chance(0.5) && !page.editing) await save(page);
    } else if (kind < 0.64) {
      if (isFree) await openAny(page);
    } else if (kind < 0.67) {
      if (isFree) await remove(page);
    } else if (kind < 0.7) {
      const isNew = device.pages.length < 3 && chance(0.6);
      const other = isNew ? null : pick(device.pages);
      if (other === device.owner || other?.editing) return;
      counts.takeovers++;
      note(device.name, "goes on in another page");
      await take(other ?? openPage(device));
    } else if (kind < 0.85) {
      if (page.busy !== null || page.dialog !== null) return;
      if (page.recreated) {
        sync(page, startOver(page));
      } else if (chance(0.3)) {
        note(page.name, "is shown again");
        writer.wake();
      } else {
        sync(page);
      }
    } else if (kind < 0.89) {
      const isPublished = stateOf(page, screen.open?.slug)?.state !== "draft";
      const kind = isPublished && chance(0.2) ? "withdraw" : "publish";
      if (isIdle && isFree) prepare(page, kind);
    } else if (kind < 0.91) {
      const state = stateOf(page, screen.open?.slug)?.state ?? "draft";
      if (isIdle && isFree && state !== "draft") {
        prepare(page, "withdraw");
      }
    } else if (kind < 0.95) {
      vim();
    } else if (kind < 0.97) {
      const { late } = github;
      if (late.length === 0) return;
      const at = Math.floor(roll() * late.length);
      const [commit = ""] = late.splice(at, 1);
      note("a stuck request arrives:", github.land(commit));
    } else if (kind < 0.98) {
      if (isFree && isIdle) await revert(page);
    } else if (kind < 0.982) {
      note("GitHub drops what is not used");
      github.collectGarbage();
    } else if (kind < 0.985) {
      if (isFree && isIdle && page === device.owner) await renew(page);
    } else if (kind < 0.99) {
      if (!isIdle || page.dialog !== null) return;
      note(page.name, "starts the workflow again");
      page.busy = "commit";
      void writer.rerun().then((result) => {
        page.busy = null;
        note(page.name, "rerun:", result.kind);
      });
    } else {
      workflow(chance(0.5) ? "pending" : "success");
      void writer.checkPublication();
      const { slug = "", text = "" } = screen.open ?? {};
      for (const name of listImageNames(text)) {
        void writer.loadImage(slug, name);
        if (chance(0.5)) void writer.loadImage(slug, name);
      }
    }
    await rest();
    if (kind < 0.3 || kind > 0.7) {
      for (const it of [...device.pages]) {
        if (it.gates.length > 0 && chance(0.3)) await advance(it);
      }
    }
  }

  async function syncAll(rounds: number): Promise<void> {
    for (let round = 0; round < rounds; round++) {
      for (const { owner } of devices) {
        if (owner === null) continue;
        let result = await owner.writer.sync();
        if (result?.kind === "recreated") {
          result = await startOver(owner);
        }
        noteSync(owner, result);
        if (round === rounds - 1 && result?.kind !== "done") {
          fail("it does not settle");
        }
      }
    }
  }

  /** Publishes the open article and answers what became of it. */
  async function publishNow(page: Page): Promise<string> {
    const slug = page.screen.open?.slug ?? "";
    const wasOut = (stateOf(page, slug)?.state ?? "draft") !== "draft";
    const prepared = await page.writer.prepareRelease("publish");
    if (!prepared.ok) return prepared.stop.reason;
    const { view } = prepared.release;
    const { at } = await contentsOf(page.device);
    const press = { slug, wasOut, view, at, tick, kind: "publish" } as const;
    presses.push({ ...press, device: page.device.name, page: page.name });
    const result = await prepared.release.commit();
    return result.kind === "stopped" ? result.stop.reason : result.kind;
  }

  function cancel(page: Page): void {
    page.dialog?.release.cancel();
    page.dialog = null;
  }

  async function finishAll(): Promise<void> {
    const isWaiting = ({ gates, busy, editing, dialog }: Page) =>
      gates.length > 0 || busy !== null || editing > 0 || dialog !== null;
    for (const device of devices) {
      const { pages, storage } = device;
      while (pages.some(isWaiting)) {
        for (const page of pages) cancel(page);
        // A page without a gate may wait for the transaction of another one.
        const page = pages.find(({ gates }) => gates.length > 0);
        if (page === undefined) await rest();
        else await advance(page);
        if (!storage.isBusy) noteOrigins(await contentsOf(device));
      }
    }
    quiet = true;
    for (const device of devices) {
      dropClipboard(device);
      for (const page of device.pages) {
        page.screen.composing = false;
        await page.writer.save();
        await page.writer.save();
      }
      const last = device.owner ?? device.pages.at(-1);
      if (last !== undefined) await take(last);
    }
    for (const commit of github.late.splice(0)) github.land(commit);
  }

  /** Mends every frontmatter, since a broken article can neither be published nor merged well. */
  async function mendAll(): Promise<void> {
    for (const [slug, text] of github.articles()) {
      if (text === mend(text)) continue;
      github.push([{ path: path(slug), content: mend(text) }]);
      byClone(slug);
    }
    for (const { owner } of devices) {
      for (const { slug, text } of owner?.writer.overview().articles ?? []) {
        if (owner === null || text === mend(text)) continue;
        await owner.writer.open(slug);
        owner.screen.type(mend);
        await owner.writer.save();
      }
    }
  }

  /** The changes of published articles are only on the devices until somebody presses the button. */
  async function publishAll(): Promise<void> {
    const waiting = () =>
      devices.flatMap(({ owner }) =>
        (owner?.writer.overview().articles ?? [])
          .filter(({ unsent }) => unsent)
          .map(({ slug }) => ({ owner, slug })),
      );
    for (let round = 0; round < 8 && waiting().length > 0; round++) {
      for (const { owner, slug } of waiting()) {
        if (owner === null) continue;
        await owner.writer.open(slug);
        const result = await publishNow(owner);
        note(owner.name, "publishes", slug, "=", result);
        if (result !== "problems" && result !== "image_missing") continue;
        // A photo of the clone does not follow a paragraph into another article, and the images of
        // another device are not in a repository that was made anew.
        const images = hasGaps ? /^!.*$/gm : /^!\[\]\(photo.*$/gm;
        owner.screen.type((text) =>
          text.replace(images, (line) => {
            dropped.add(line);
            return "";
          }),
        );
        await owner.writer.save();
      }
      await syncAll(1);
    }
    if (waiting().length > 0) fail("changes can never go out");
  }

  async function checkEnd(): Promise<void> {
    const articles = github.articles();
    const files = github.treeOf();
    const present = new Set<string>();
    for (const [slug, text] of articles) {
      for (const line of linesOf(text)) present.add(line);
      if (readArticle(normalizeArticleText(text)) === null) {
        fail("broken frontmatter");
      }
      for (const name of listImageNames(text)) {
        if (name !== PHOTO && !hasGaps && !files.has(path(slug, name))) {
          fail("an image is missing");
        }
      }
      const photo = github.read(path(slug, PHOTO));
      const of = photo && /photo of (.*)$/.exec(photo)?.[1];
      let from: string | undefined = slug;
      while (of && from !== undefined && !isSameArticle(from, of)) {
        from = origins.get(from) ?? origins.get(formerSlugs.get(from) ?? "");
      }
      if (of && from === undefined) fail("the photo is of another article");
    }
    for (const [slug, former] of formerSlugs) {
      const isTwice = articles.has(former) && articles.has(slug);
      if (isTwice && !hasGaps && !wasDeleted(slug)) {
        fail(`${slug} is there under its old slug too`);
      }
    }
    for (const line of typed) {
      if (!dropped.has(line) && !present.has(line)) fail(`lost ${line}`);
    }
    for (const device of devices) {
      const mine = (await contentsOf(device)).articles;
      for (const slug of new Set([...mine.keys(), ...articles.keys()])) {
        const text = mine.get(slug)?.text ?? null;
        if (normalize(text) !== normalize(articles.get(slug) ?? null)) {
          fail(`${device.name} differs from GitHub`);
        }
      }
      const { unsent, articles: list } = device.owner?.writer.overview() ?? {};
      if (unsent !== 0) fail("the list has unsent articles");
      for (const { slug, state } of list ?? []) {
        if ((state !== "draft") !== allowed.has(slug)) {
          fail("the list has another state");
        }
      }
    }
    const isAlone = actors.size === 1 && counts.takeovers === 0;
    // In a new repository, a device that had not heard of its first commit finds its own article.
    if (isAlone && !fullStore && !hasGaps && origins.size > 0) {
      fail("a copy although one page wrote");
    }
  }

  async function checkButtons(): Promise<void> {
    const owner = devices[0]?.owner;
    if (!owner) return;
    const { articles } = owner.writer.overview();
    // The images of a device that has gone over to a new repository may not be there.
    const unsure = hasGaps ? "\n![](" : PHOTO_LINE;
    const article = articles.find(({ text }) => !text.includes(unsure));
    if (article === undefined) return;
    await owner.writer.open(article.slug);
    const result = await publishNow(owner);
    if (result !== "done" && result !== "unchanged") {
      fail(`cannot publish any more: ${result}`);
    }
    for (const state of ["pending", "success"] as const) {
      const commit = workflow(state);
      const read = await owner.writer.checkPublication();
      const found = read.ok ? read.publication : null;
      const expected = state === "pending" ? "working" : "done";
      if (found?.commit !== commit || found?.state !== expected) {
        fail("the outcome of the workflow is not seen");
      }
    }
  }

  if (focus) {
    // Two devices start with the same article, and it is published much.
    const isDated = chance(0.6);
    const out = isDated && chance(0.8) ? "\npublished: true" : "";
    const date = isDated ? "\ndate: 2026-01-01T00:00:00Z" : "";
    const title = type("title a0").slice(6);
    const text = `---\ntitle: ${title}\ntags: [日記]${date}${out}\n---\n\n${type("t0")}\n`;
    github.push([{ path: path("20260101-000000"), content: text }]);
    byClone("20260101-000000");
  }
  quiet = true;
  for (const device of devices) {
    await take(openPage(device));
    if (focus) await device.owner?.writer.sync();
    if (device.owner) await openAny(device.owner);
  }
  quiet = false;

  const steps = (20 + Math.floor(roll() * 100)) * (focus ? 2 : 1);
  for (let n = 0; n < steps && problems.length === 0; n++) {
    await step();
    checkPublished();
    for (const device of devices) await checkSeen(device);
  }
  if (problems.length > 0) return { problems, log, counts };

  note("---- everything settles ----");
  await finishAll();
  await syncAll(4);
  await mendAll();
  await syncAll(3);
  await publishAll();
  await syncAll(2);
  checkPublished();
  for (const device of devices) await checkSeen(device);
  await checkEnd();
  await checkButtons();
  checkPublished();
  for (const { database } of devices) database?.close();
  return { problems, log, counts: { ...counts, copies: origins.size } };
}
