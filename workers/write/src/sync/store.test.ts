import { forceCloseDatabase, IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDatabase, resultOf, transact } from "./indexed-db";
import type { DeviceState, StoredArticle } from "./ports";
import { openStore } from "./store";

const FAKE_STORE = IDBObjectStore.prototype;

const article = (slug: string, text: string | null): StoredArticle => ({
  slug,
  text,
  base: null,
  held: null,
  copyOf: null,
});

const image = (key: string, sha: string | null = null, inMain = false) => ({
  key,
  sha,
  inMain,
});

const bytes = (...values: number[]) => new Uint8Array(values);

const setText = (slug: string, text: string) => (state: DeviceState) => {
  state.articles.set(slug, article(slug, text));
  return text;
};

const NOT_OWNER = { ok: false, failure: "not_owner" };
const FULL = { ok: false, failure: "full" };
const BROKEN = { ok: false, failure: "broken" };

let factory: IDBFactory;
beforeEach(() => {
  factory = new IDBFactory();
});
afterEach(() => {
  vi.restoreAllMocks();
});

/** Opens the storage as a page does, and makes it the one that writes. */
async function openAs(owner: string) {
  const store = openStore({ factory });
  await store.take(owner, () => null);
  return store;
}

/** The texts that a page opened now would find. */
async function readAll(): Promise<Record<string, string | null>> {
  const store = openStore({ factory });
  const read = await store.take("reader", ({ articles }) =>
    Object.fromEntries([...articles].map(([slug, { text }]) => [slug, text])),
  );
  return read.ok ? read.value : {};
}

/** Makes the next writes fail for want of room, until something is deleted. */
function fillUp(onRoom: () => void = () => {}): void {
  const { put, delete: remove } = FAKE_STORE;
  let isFull = true;
  vi.spyOn(FAKE_STORE, "put").mockImplementation(function (
    this: IDBObjectStore,
    ...given
  ) {
    if (isFull) throw new DOMException("No room", "QuotaExceededError");
    return put.apply(this, given);
  });
  vi.spyOn(FAKE_STORE, "delete").mockImplementation(function (
    this: IDBObjectStore,
    key,
  ) {
    isFull = false;
    onRoom();
    return remove.call(this, key);
  });
}

describe("持ち主", () => {
  it("最後に開いた画面だけが書ける", async () => {
    const one = await openAs("one");
    expect(await one.update("one", ["a"], setText("a", "一"))).toEqual({
      ok: true,
      value: "一",
    });
    const two = openStore({ factory });
    const previous = await two.take("two", (_, before) => before);
    expect(previous).toEqual({ ok: true, value: "one" });

    const change = vi.fn(setText("a", "古い画面"));
    expect(await one.update("one", ["a"], change)).toEqual(NOT_OWNER);
    expect(change).not.toHaveBeenCalled();
    expect(await one.writeTexts("one", new Map(), new Set())).toEqual(
      NOT_OWNER,
    );
    expect(await one.writeImage("one", image("i"), bytes(1))).toEqual(
      NOT_OWNER,
    );
    expect(await one.writeFiles("one", new Map())).toEqual(NOT_OWNER);
    expect(await readAll()).toEqual({ a: "一" });
  });

  it("2 つの画面が同時に書いても、始めた順に 1 つずつ行う", async () => {
    const one = await openAs("one");
    const two = openStore({ factory });
    // Opens the connection of the second page before the race.
    await two.readTexts();
    const results = await Promise.all([
      one.update("one", ["a"], setText("a", "先")),
      two.take("two", ({ articles }) => articles.get("a")?.text),
      one.update("one", ["a"], setText("a", "後")),
      two.update("two", ["b"], setText("b", "二つ目")),
      one.update("one", "all", (state) => state.articles.clear()),
    ]);
    expect(results).toEqual([
      { ok: true, value: "先" },
      { ok: true, value: "先" },
      NOT_OWNER,
      { ok: true, value: "二つ目" },
      NOT_OWNER,
    ]);
    expect(await readAll()).toEqual({ a: "先", b: "二つ目" });
  });

  it("1 つの記事への同時の書き込みは、前の結果の上に重なる", async () => {
    const store = await openAs("one");
    await store.update("one", [], setText("a", ""));
    const add = (letter: string) => (state: DeviceState) => {
      const text = `${state.articles.get("a")?.text}${letter}`;
      state.articles.set("a", article("a", text));
    };
    await Promise.all(
      [..."あいうえお"].map((letter) =>
        store.update("one", ["a"], add(letter)),
      ),
    );
    expect(await readAll()).toEqual({ a: "あいうえお" });
  });

  it("番号を失った画面は、控えを足すことだけができる", async () => {
    const one = await openAs("one");
    const two = await openAs("two");
    await two.update("two", [], setText("a", "新しい画面"));
    expect(await one.add(article("copy", "控え"))).toEqual({
      ok: true,
      value: null,
    });
    expect(await one.add(article("a", "古い画面"))).toEqual(BROKEN);
    expect(await readAll()).toEqual({ a: "新しい画面", copy: "控え" });
  });
});

describe("トランザクション", () => {
  it("途中で失敗したら、前に書いた分も残さない", async () => {
    const store = await openAs("one");
    await store.update("one", [], setText("a", "前"));
    const { put } = FAKE_STORE;
    let count = 0;
    vi.spyOn(FAKE_STORE, "put").mockImplementation(function (
      this: IDBObjectStore,
      ...given
    ) {
      if (++count === 3) throw new DOMException("", "UnknownError");
      return put.apply(this, given);
    });
    const failed = await store.update("one", ["a"], (state) => {
      state.at = "commit";
      setText("a", "後")(state);
      setText("b", "後")(state);
    });
    expect(failed).toEqual(BROKEN);
    vi.restoreAllMocks();
    expect(await readAll()).toEqual({ a: "前" });
    const at = await openStore({ factory }).take("x", (state) => state.at);
    expect(at).toEqual({ ok: true, value: null });
  });

  it("変える関数が投げたら、何も書かずに同じものを投げる", async () => {
    const store = await openAs("one");
    const error = new Error("A mistake");
    await expect(
      store.update("one", [], (state) => {
        setText("a", "途中")(state);
        throw error;
      }),
    ).rejects.toBe(error);
    expect(await readAll()).toEqual({});
  });

  it("書き込みの失敗を、後の要求の失敗より先に伝える", async () => {
    const database = await openDatabase(factory, "test", 1, (it) =>
      it.createObjectStore("items"),
    );
    const write = transact(database, ["items"], "readwrite", async (it) => {
      const store = it.objectStore("items");
      store.add("一", "key");
      store.add("二", "key");
      return resultOf(store.get("key"));
    });
    await expect(write).rejects.toMatchObject({ name: "ConstraintError" });
  });

  it("頼まれた記事だけを読み、変えた記事だけを書く", async () => {
    const store = await openAs("one");
    await store.update("one", [], (state) => {
      for (const slug of ["a", "b", "c"]) setText(slug, slug)(state);
    });
    const put = vi.spyOn(FAKE_STORE, "put");
    const seen = await store.update("one", ["a", "b", "x"], (state) => {
      const slugs = [...state.articles.keys()];
      state.articles.delete("a");
      state.articles.set("d", article("d", "d"));
      return slugs;
    });
    expect(seen).toEqual({ ok: true, value: ["a", "b"] });
    // The record of the device and the new article.
    expect(put).toHaveBeenCalledTimes(2);
    expect(await readAll()).toEqual({ b: "b", c: "c", d: "d" });
  });

  it("全部の値を、次に開いた画面が読める", async () => {
    const store = await openAs("one");
    const held = { read: "a", sent: null, base: "b" };
    const whole = { ...article("a", "文章"), base: "土台", held, copyOf: "z" };
    const watched = {
      ...{ sha: "s", message: "m", date: 1 },
      ...{ seenAt: 2, from: "f" },
    };
    const release = { slug: "a", kind: "withdraw" } as const;
    const sending = { commit: "c", articles: [], release };
    await store.update("one", [], (state) => {
      state.articles.set("a", whole);
      Object.assign(state, { at: "commit", sending, watched });
    });
    const read = await openStore({ factory }).take("two", (state) => ({
      ...state,
      articles: [...state.articles.values()],
    }));
    expect(read).toEqual({
      ok: true,
      value: { articles: [whole], at: "commit", sending, watched },
    });
  });
});

describe("端末の空き", () => {
  it("読み直せる画像を捨てて書き直し、main に無い画像は捨てない", async () => {
    const store = await openAs("one");
    await store.writeImage("one", image("new.png"), bytes(1));
    await store.writeImage("one", image("sent.png", "s1"), bytes(2));
    await store.writeImage("one", image("old.png", "s2", true), bytes(3));
    fillUp();
    const change = vi.fn(setText("a", "本文"));
    expect(await store.update("one", [], change)).toEqual({
      ok: true,
      value: "本文",
    });
    expect(change).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
    expect(await readAll()).toEqual({ a: "本文" });
    const reader = openStore({ factory });
    const kept = await reader.readImages();
    expect(kept.ok && [...kept.value.images.keys()]).toEqual([
      "new.png",
      "sent.png",
    ]);
    const read = async (key: string) => {
      const result = await reader.readImageBytes(key);
      return result.ok && result.value;
    };
    expect(await read("new.png")).toEqual(bytes(1));
    expect(await read("sent.png")).toEqual(bytes(2));
    expect(await read("old.png")).toBeNull();
  });

  it("捨てられる画像が無ければ、何も書かずに空きが無いと伝える", async () => {
    const store = await openAs("one");
    await store.writeImage("one", image("new.png", "s1"), bytes(1));
    fillUp();
    expect(await store.update("one", [], setText("a", "本文"))).toEqual(FULL);
    expect(await store.writeImage("one", image("b.png"), bytes(2))).toEqual(
      FULL,
    );
    vi.restoreAllMocks();
    expect(await readAll()).toEqual({});
    expect(await store.readImageBytes("new.png")).toEqual({
      ok: true,
      value: bytes(1),
    });
  });

  it("書き直す前に別の画面が開いたら、書かない", async () => {
    const store = await openAs("one");
    const other = openStore({ factory });
    await other.writeImage("one", image("old.png", "s", true), bytes(1));
    let taken: Promise<unknown> | null = null;
    fillUp(() => {
      taken ??= other.take("two", setText("a", "新しい画面"));
    });
    const late = await store.update("one", ["a"], setText("a", "古い画面"));
    expect(late).toEqual(NOT_OWNER);
    expect(await taken).toMatchObject({ ok: true });
    vi.restoreAllMocks();
    expect(await readAll()).toEqual({ a: "新しい画面" });
  });
});

describe("接続", () => {
  it("ブラウザが閉じたら、開き直す", async () => {
    const open = vi.spyOn(factory, "open");
    const store = await openAs("one");
    const connection = (at: number) => open.mock.results[at]?.value.result;
    forceCloseDatabase(connection(0));
    expect(await store.update("one", [], setText("a", "本文"))).toMatchObject({
      ok: true,
    });
    // Also when the browser has not told it.
    connection(1).close();
    expect(await store.update("one", ["a"], () => 1)).toEqual({
      ok: true,
      value: 1,
    });
    expect(open).toHaveBeenCalledTimes(3);
  });

  it("開けなければ、壊れていると伝え、次にもう一度開く", async () => {
    const store = openStore({ factory });
    const { open } = factory;
    const spy = vi.spyOn(factory, "open").mockImplementation(() => {
      throw new DOMException("", "UnknownError");
    });
    expect(await store.take("one", () => null)).toEqual(BROKEN);
    spy.mockImplementation((...given) => open.apply(factory, given));
    expect(await store.take("one", () => null)).toMatchObject({ ok: true });
  });

  it("新しい版の画面がデータベースを直すのを、妨げない", async () => {
    const store = await openAs("one");
    const newer = await openDatabase(factory, "lina-write", 2, () => {});
    expect(newer.version).toBe(2);
    expect(await store.readTexts()).toEqual(BROKEN);
  });
});

describe("GitHub から読んだもの", () => {
  it("文章を SHA で覚え、使われなくなったものを捨てる", async () => {
    const store = await openAs("one");
    const texts = new Map([
      ["s1", "一"],
      ["s2", null],
    ]);
    await store.writeTexts("one", texts, new Set(["s1", "s2"]));
    expect(await store.readTexts()).toEqual({ ok: true, value: texts });
    await store.writeTexts("one", new Map([["s3", "三"]]), new Set(["s2"]));
    expect(await store.readTexts()).toEqual({
      ok: true,
      value: new Map([
        ["s2", null],
        ["s3", "三"],
      ]),
    });
  });

  it("記事の横のファイルを足していき、同じ画像が main にあると覚える", async () => {
    const store = await openAs("one");
    await store.writeImage("one", image("same.png", "s1"), bytes(1));
    await store.writeImage("one", image("unsent.png"), bytes(2));
    await store.writeImage("one", image("other.png", "s2"), bytes(3));
    await store.writeImage("one", image("s3", "s3"), bytes(4));
    await store.writeFiles("one", new Map([["a", new Map([["old", "s0"]])]]));
    const names = new Map([
      ["same.png", "s1"],
      ["unsent.png", "s4"],
      ["other.png", "s3"],
    ]);
    await store.writeFiles("one", new Map([["a", names]]));
    const read = await store.readImages();
    if (!read.ok) throw new Error(read.failure);
    expect(read.value.files).toEqual(
      new Map([["a", new Map([["old", "s0"], ...names])]]),
    );
    expect([...read.value.images.values()]).toEqual([
      image("other.png", "s2"),
      image("s3", "s3", true),
      image("same.png", "s1", true),
      image("unsent.png", "s4", true),
    ]);
  });

  it("画像の記録だけを変えても、中身は残る", async () => {
    const store = await openAs("one");
    await store.writeImage("one", image("a.png"), bytes(1));
    await store.writeImage("one", image("a.png", "s1"), null);
    expect(await store.readImageBytes("a.png")).toEqual({
      ok: true,
      value: bytes(1),
    });
    expect(await store.readImageBytes("b.png")).toEqual({
      ok: true,
      value: null,
    });
  });
});
