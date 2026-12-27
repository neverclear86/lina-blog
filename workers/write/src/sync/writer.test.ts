import { describe, expect, it, vi } from "vitest";
import { isPublished } from "../../../../src/lib/article/article-text";
import { FakeGitHub } from "./fake-github";
import { FakeClock, FakeScreen } from "./fake-page";
import { FakeStorage } from "./fake-store";
import type { GitHub, GitHubFailure, ShowReason, Store } from "./ports";
import type { ReleaseResult } from "./publish";
import { createWriter } from "./writer";

const A = "20261225-aaaaaa";
const B = "20261225-bbbbbb";

/** An article with a line for each field, and `paragraphs` as its body. */
function article(
  paragraphs: readonly string[] = ["一", "二", "三"],
  fields: Record<string, string> = {},
): string {
  const yaml = Object.entries({ title: "題", tags: "[日記]", ...fields });
  const lines = yaml.map(([name, value]) => `${name}: ${value}\n`).join("");
  return `---\n${lines}---\n\n${paragraphs.join("\n\n")}\n`;
}

/** An article that is out. */
const out = (paragraphs?: readonly string[], fields = {}) =>
  article(paragraphs, {
    date: "2026-12-25T00:00:00Z",
    published: "true",
    ...fields,
  });

const png = (content: string) =>
  new Uint8Array([
    ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    ...new TextEncoder().encode(content),
  ]);

const index = (slug: string) => `articles/${slug}/index.md`;
const auto = (slug: string) => `${slug}\n\n[skip ci]\n`;

const failing = (failure: GitHubFailure) => async () =>
  ({ ok: false, failure }) as const;
const NO_ANSWER = failing({ kind: "unreachable" });
const NO_BLOB = failing({ kind: "refused", message: "blob not found" });

/** The repository with these articles. */
function repository(texts: Record<string, string> = {}): FakeGitHub {
  const hub = new FakeGitHub();
  write(hub, texts);
  return hub;
}

/** Pushes articles from a clone. `null` deletes one. */
function write(hub: FakeGitHub, texts: Record<string, string | null>): string {
  const changes = Object.entries(texts).map(([slug, content]) => ({
    path: index(slug),
    content,
  }));
  return hub.push(changes);
}

/** The messages of the commits after `from`, the oldest first. */
function messages(hub: FakeGitHub, from: string): string[] {
  const list = hub.list(hub.main, 1);
  const at = list.findIndex(({ sha }) => sha === from);
  return list
    .slice(0, at)
    .map(({ message }) => message)
    .reverse();
}

/** Opens a page. `github` and `store` replace functions of the two, now or later. */
async function openPage(
  hub: FakeGitHub,
  {
    name = "phone",
    storage = new FakeStorage(),
  }: { name?: string; storage?: FakeStorage } = {},
) {
  const reasons: ShowReason[] = [];
  const screen = new FakeScreen((reason) => reasons.push(reason));
  const clock = new FakeClock(name);
  const github: GitHub = { ...hub.connect() };
  const store: Store = { ...storage.connect() };
  // The functions are looked up at each call, so that a test can replace them.
  const late = <T extends object>(target: T): T =>
    Object.fromEntries(
      Object.keys(target).map((key) => [
        key,
        (...given: unknown[]) =>
          (target as Record<string, (...it: unknown[]) => unknown>)[key]?.(
            ...given,
          ),
      ]),
    ) as T;
  const writer = createWriter({
    github: late(github),
    store: late(store),
    screen,
    clock,
  });
  await writer.take();
  return {
    writer,
    screen,
    clock,
    github,
    store,
    storage,
    reasons,
    /** Opens an article and changes it on the screen. */
    async edit(slug: string, change: (text: string) => string) {
      await writer.open(slug);
      screen.type(change);
    },
    async publish(kind: "publish" | "withdraw" = "publish") {
      const prepared = await writer.prepareRelease(kind);
      if (!prepared.ok) return prepared.stop;
      return prepared.release.commit();
    },
    find: (slug: string) =>
      writer.overview().articles.find((it) => it.slug === slug),
    texts: () =>
      Object.fromEntries(
        writer.overview().articles.map(({ slug, text }) => [slug, text]),
      ),
  };
}

type Page = Awaited<ReturnType<typeof openPage>>;

/** Opens a page that has synced and shows an article. */
async function openSynced(
  hub: FakeGitHub,
  slug: string | null = A,
  options?: Parameters<typeof openPage>[1],
): Promise<Page> {
  const page = await openPage(hub, options);
  expect(await page.writer.sync()).toMatchObject({ kind: "done" });
  if (slug !== null) await page.writer.open(slug);
  return page;
}

/** Runs `work` once, before `github` answers to `name`. */
function during(
  page: Page,
  name: keyof GitHub,
  work: () => Promise<unknown> | unknown,
): void {
  const { github } = page;
  const original = github[name] as (...given: never[]) => Promise<unknown>;
  Object.assign(github, {
    [name]: async (...given: never[]) => {
      Object.assign(github, { [name]: original });
      await work();
      return original(...given);
    },
  });
}

const replace = (from: string, to: string) => (text: string) =>
  text.replace(from, to);

describe("同期", () => {
  it("新しい記事を [skip ci] つきのコミットで送り、ほかの端末に届く", async () => {
    const hub = repository();
    const before = hub.main;
    const phone = await openPage(hub);
    const made = await phone.writer.create(article());
    expect(phone.writer.overview().unsent).toBe(1);
    expect(await phone.writer.sync()).toEqual({ kind: "done", released: null });
    const slug = made.ok ? made.slug : "";
    expect(messages(hub, before)).toEqual([auto(slug)]);
    expect(phone.writer.overview().unsent).toBe(0);

    const pc = await openSynced(hub, null, { name: "pc" });
    expect(pc.texts()).toEqual({ [slug]: article() });
  });

  it("1 つのコミットは 1 つの記事だけを変え、main は 1 回だけ進める", async () => {
    const hub = repository({ [A]: article(), [B]: article() });
    const phone = await openSynced(hub);
    const moves = vi.fn();
    hub.onMove = moves;
    const before = hub.main;
    await phone.edit(A, replace("一", "A の一"));
    await phone.edit(B, replace("一", "B の一"));
    await phone.writer.sync();
    expect(messages(hub, before)).toEqual([auto(A), auto(B)]);
    expect(moves).toHaveBeenCalledTimes(1);
  });

  it("変わったものが無ければ、コミットを作らない", async () => {
    const hub = repository({ [A]: article(), [B]: out() });
    const before = hub.main;
    const phone = await openSynced(hub);
    await phone.writer.sync();
    expect(hub.main).toBe(before);
    expect(phone.reasons).toEqual(["opened"]);
  });

  it("2 台の別の段落の直しは、1 つに合わさる", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    const pc = await openSynced(hub, A, { name: "pc" });
    phone.screen.type(replace("一", "一の直し"));
    pc.screen.type(replace("三", "三の直し"));
    await phone.writer.sync();
    await pc.writer.sync();
    await phone.writer.sync();
    const merged = article(["一の直し", "二", "三の直し"]);
    expect(hub.articles()).toEqual(new Map([[A, merged]]));
    expect(phone.screen.open?.text).toBe(merged);
    expect(pc.screen.open?.text).toBe(merged);
  });

  it("同じ段落の直しは控えになり、画面はそのまま控えを書き続ける", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    write(hub, { [A]: article(["向こう", "二", "三"]) });
    await phone.writer.sync();

    const slug = phone.screen.open?.slug ?? "";
    expect(slug).not.toBe(A);
    expect(phone.reasons).toEqual(["opened", "copied"]);
    const copy = article(["手元", "二", "三"], { title: "題（控え）" });
    expect(hub.articles()).toEqual(
      new Map([
        [A, article(["向こう", "二", "三"])],
        [slug, copy],
      ]),
    );
    expect(phone.find(slug)?.unsent).toBe(false);
    expect(phone.storage.contents.articles.get(slug)?.copyOf).toBe(A);
    phone.screen.type(replace("手元", "手元の続き"));
    await phone.writer.sync();
    expect(phone.writer.overview().articles).toHaveLength(2);
  });

  it("同期の間に打った文字を残し、次の同期で送る", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "一の直し"));
    write(hub, { [A]: article(["一", "二", "三の直し"]) });
    during(phone, "moveMain", () =>
      phone.screen.type((text) => `${text}\n四\n`),
    );
    await phone.writer.sync();
    const merged = ["一の直し", "二", "三の直し"];
    expect(hub.articles().get(A)).toBe(article(merged));
    expect(phone.screen.open?.text).toBe(article([...merged, "四"]));
    expect(phone.find(A)?.unsent).toBe(true);
    await phone.writer.sync();
    expect(hub.articles().get(A)).toBe(article([...merged, "四"]));
    expect(phone.writer.overview().articles).toHaveLength(1);
  });

  it("同期の間に打った文字は、控えにも残る", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    write(hub, { [A]: article(["向こう", "二", "三"]) });
    during(phone, "moveMain", () =>
      phone.screen.type((text) => `${text}\n四\n`),
    );
    await phone.writer.sync();
    const slug = phone.screen.open?.slug ?? "";
    expect(phone.find(slug)?.unsent).toBe(true);
    expect(phone.storage.contents.articles.get(slug)?.copyOf).toBe(A);
    expect(phone.screen.open?.text).toContain("\n手元\n\n二\n\n三\n\n四\n");
    await phone.writer.sync();
    expect(hub.articles().get(slug)).toBe(phone.screen.open?.text);
  });

  it("保存していない文章を送って画面が終わっても、消したことにならない", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    const { moveMain } = phone.github;
    phone.github.moveMain = async (commit) => {
      await moveMain(commit);
      return NO_ANSWER();
    };
    await phone.writer.sync();
    const { storage } = phone;
    const next = await openSynced(hub, A, { storage });
    const sent = article(["手元", "二", "三"]);
    expect(next.screen.open?.text).toBe(sent);
    expect(hub.articles()).toEqual(new Map([[A, sent]]));
  });

  it("main が先に進んでいたら、間をあけてやり直す", async () => {
    const hub = repository({ [A]: article(), [B]: article() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    during(phone, "moveMain", () => write(hub, { [B]: article(["向こう"]) }));
    const syncing = phone.writer.sync();
    await phone.clock.pass(999);
    expect(phone.clock.waiting).toContain(1);
    await phone.clock.pass(1);
    expect(await syncing).toMatchObject({ kind: "done" });
    expect(hub.articles().get(A)).toBe(article(["手元", "二", "三"]));
    expect(phone.texts()[B]).toBe(article(["向こう"]));
  });

  it("5 回続けて先を越されたら、次の回に回す", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    const { moveMain } = phone.github;
    phone.github.moveMain = async (commit) => {
      hub.push([]);
      return moveMain(commit);
    };
    const syncing = phone.writer.sync();
    await phone.clock.pass(1000 + 2000 + 4000 + 8000);
    expect(await syncing).toMatchObject({ kind: "later" });
    phone.github.moveMain = moveMain;
    expect(await phone.writer.sync()).toMatchObject({ kind: "done" });
    expect(phone.writer.overview().articles).toHaveLength(1);
  });

  it("返事だけが届かなかったコミットを、控えを作らずに片付ける", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    const { moveMain } = phone.github;
    phone.github.moveMain = async (commit) => {
      await moveMain(commit);
      return NO_ANSWER();
    };
    expect(await phone.writer.sync()).toMatchObject({
      kind: "failed",
      problem: { from: "github", failure: { kind: "unreachable" } },
    });
    const sent = hub.main;
    phone.github.moveMain = moveMain;
    // In the paragraph that was sent, where a merge from the old base would clash.
    phone.screen.type(replace("手元", "手元の続き"));
    await phone.writer.sync();
    expect(hub.contains(hub.main, sent)).toBe(true);
    expect(hub.articles()).toEqual(
      new Map([[A, article(["手元の続き", "二", "三"])]]),
    );
  });

  it("main の古い返事で、文章を戻さない", async () => {
    const hub = repository({ [A]: article() });
    const old = hub.main;
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    await phone.writer.sync();
    phone.github.readMain = async () => ({ ok: true, value: old });
    expect(await phone.writer.sync()).toMatchObject({ kind: "done" });
    expect(phone.screen.open?.text).toBe(article(["手元", "二", "三"]));
    expect(hub.articles().get(A)).toBe(article(["手元", "二", "三"]));
  });

  it("GitHub で消えた記事は端末からも消え、直していたら下書きで残る", async () => {
    const hub = repository({ [A]: article(), [B]: out() });
    const phone = await openSynced(hub, B);
    phone.screen.type(replace("一", "手元"));
    write(hub, { [A]: null, [B]: null });
    await phone.writer.sync();
    const kept = article(["手元", "二", "三"], {
      date: "2026-12-25T00:00:00Z",
    });
    expect(phone.texts()).toEqual({ [B]: kept });
    expect(hub.articles()).toEqual(new Map([[B, kept]]));

    write(hub, { [B]: null });
    await phone.writer.sync();
    expect(phone.screen.open).toBeNull();
    expect(phone.reasons.at(-1)).toBe("deleted");
  });

  it("UTF-8 でない記事と通常のファイルでない記事には、どちらの側も触らない", async () => {
    const hub = repository({ [A]: article(), [B]: article() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    hub.push([{ path: index(A), content: new Uint8Array([0xff, 0x41]) }]);
    const { readTree } = phone.github;
    phone.github.readTree = async (tree) => {
      const files = await readTree(tree);
      if (!files.ok) return files;
      const value = files.value.map((file) =>
        file.path === index(B) ? { ...file, regular: false } : file,
      );
      return { ok: true, value };
    };
    const before = hub.main;
    expect(await phone.writer.sync()).toMatchObject({ kind: "done" });
    expect(hub.main).toBe(before);
    expect(phone.texts()).toEqual({
      [A]: article(["手元", "二", "三"]),
      [B]: article(),
    });
  });

  it("下書きの改行は揃えて送り、公開中の記事の改行には触らない", async () => {
    const crlf = (text: string) => text.replaceAll("\n", "\r\n");
    const hub = repository({ [A]: crlf(article()), [B]: crlf(out()) });
    const phone = await openSynced(hub);
    expect(hub.articles()).toEqual(
      new Map([
        [A, article()],
        [B, crlf(out())],
      ]),
    );
    expect(phone.writer.overview().unsent).toBe(0);
    expect(phone.find(B)?.state).toBe("published");
  });

  it("末尾の改行だけの違いでは、画面を替えない", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    const typed = article(["一", "二", "三", "四"]).trimEnd();
    phone.screen.type(() => typed);
    await phone.writer.sync();
    expect(phone.screen.open?.text).toBe(typed);
    expect(phone.find(A)?.unsent).toBe(false);
  });
});

describe("消す", () => {
  it.each([
    ["控えに分かれた", ["手元", "二", "三"], ["向こう", "二", "三"]],
    ["直しが合わさった", ["一", "二", "手元"], ["向こう", "二", "三"]],
  ])(
    "押した直後に、同期でほかの直しが届いたら、消さない: %s",
    async (_, mine, theirs) => {
      const hub = repository({ [A]: article() });
      const phone = await openSynced(hub);
      phone.screen.type(() => article(mine));
      write(hub, { [A]: article(theirs) });
      const { update } = phone.store;
      let removing: Promise<unknown> = Promise.resolve();
      during(phone, "moveMain", () => {
        // The next transaction is the one that brings the article forward.
        phone.store.update = (...given) => {
          phone.store.update = update;
          removing = phone.writer.remove(A);
          return update(...given);
        };
      });
      await phone.writer.sync();
      expect(await removing).toEqual({ ok: false, reason: "changed" });
      await phone.writer.sync();
      expect(hub.articles().get(A)).toContain("向こう");
      expect(phone.find(A)?.text).toContain("向こう");
    },
  );
});

describe("公開中の記事と同期", () => {
  it("直しを送らずに端末へ残し、ほかの記事は送る", async () => {
    const hub = repository({ [A]: out(), [B]: article() });
    const phone = await openSynced(hub);
    await phone.edit(B, replace("一", "下書きの直し"));
    await phone.edit(A, replace("一", "公開中の直し"));
    await phone.writer.sync();
    expect(hub.articles()).toEqual(
      new Map([
        [A, out()],
        [B, article(["下書きの直し", "二", "三"])],
      ]),
    );
    expect(phone.find(A)).toMatchObject({ state: "edited", unsent: true });
    expect(phone.writer.overview().unsent).toBe(1);
  });

  it("vim の直しは、公開中の記事でも取り込む", async () => {
    const hub = repository({ [A]: out() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    write(hub, { [A]: out(["一", "二", "向こう"]) });
    await phone.writer.sync();
    expect(phone.screen.open?.text).toBe(out(["手元", "二", "向こう"]));
    expect(hub.articles().get(A)).toBe(out(["一", "二", "向こう"]));
  });

  it("手元で published を true にしただけでは、公開しない", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    phone.screen.type(() => out());
    const made = await phone.writer.create(out(["新しい記事"]));
    expect(await phone.writer.sync()).toMatchObject({ kind: "done" });
    expect(hub.articles()).toEqual(new Map([[A, article()]]));
    expect(phone.find(A)).toMatchObject({ state: "draft", unsent: true });
    expect(phone.find(made.ok ? made.slug : "")?.state).toBe("draft");
  });

  it("手元の published が欠けても、取り下げない", async () => {
    const hub = repository({ [A]: out() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("published: true", "published: tru"));
    await phone.writer.sync();
    phone.screen.type(replace("published: tru\n", ""));
    await phone.writer.sync();
    expect(hub.articles().get(A)).toBe(out());
    expect(phone.find(A)?.state).toBe("edited");
  });

  it("同じ段落が直されていたら、控えは下書きになる", async () => {
    const hub = repository({ [A]: out() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    const theirs = out(["向こう", "二", "三"]).replaceAll("\n", "\r\n");
    write(hub, { [A]: theirs });
    await phone.writer.sync();
    const texts = hub.articles();
    expect(texts.get(A)).toBe(theirs);
    expect(isPublished(texts.get(phone.screen.open?.slug ?? "") ?? "")).toBe(
      false,
    );
    expect(texts.size).toBe(2);
  });

  it("消せない。取り下げてから消す", async () => {
    const hub = repository({ [A]: out() });
    const phone = await openSynced(hub);
    expect(await phone.writer.remove(A)).toEqual({
      ok: false,
      reason: "published",
    });
    expect(await phone.publish("withdraw")).toEqual({ kind: "done" });
    expect(await phone.writer.remove(A)).toEqual({ ok: true });
    await phone.writer.sync();
    expect(hub.articles().size).toBe(0);
  });

  it("手元で消した下書きがほかで公開されていたら、消さずに戻す", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    await phone.writer.remove(A);
    write(hub, { [A]: out(["一", "二", "三"]) });
    await phone.writer.sync();
    expect(hub.articles().get(A)).toBe(out());
    expect(phone.find(A)).toMatchObject({ state: "published", text: out() });
  });

  it("出ている版に戻すと決めた後に打った文字があれば、戻さない", async () => {
    const hub = repository({ [A]: out() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    const reverting = phone.writer.revert(A);
    phone.screen.type(replace("手元", "手元の続き"));
    expect(await reverting).toEqual({ ok: false, reason: "changed" });
    expect(phone.screen.open?.text).toContain("手元の続き");
  });

  it("出ている版に戻すと、公開していない直しが消える", async () => {
    const hub = repository({ [A]: out(), [B]: article() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    expect(await phone.writer.revert(A)).toEqual({ ok: true });
    expect(phone.screen.open?.text).toBe(out());
    expect(phone.find(A)?.state).toBe("published");
    expect(await phone.writer.revert(B)).toEqual({
      ok: false,
      reason: "not_published",
    });
    phone.screen.composing = true;
    expect(await phone.writer.revert(A)).toMatchObject({ reason: "composing" });
  });
});

describe("変換の途中", () => {
  it("本文を替えずに待ち、終わったら控えを作らずに合わせる", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "一の直し"));
    write(hub, { [A]: article(["一", "二", "三の直し"]) });
    phone.screen.composing = true;
    await phone.writer.sync();
    expect(phone.screen.open?.text).toBe(article(["一の直し", "二", "三"]));
    const sent = article(["一の直し", "二", "三の直し"]);
    expect(hub.articles().get(A)).toBe(sent);

    // While it waits, the article is left out, and so is what others write in it.
    phone.screen.type(replace("一の直し", "一の直しの続き"));
    write(hub, { [A]: article(["一の直し", "二", "三の直し", "四"]) });
    const before = hub.main;
    expect(await phone.writer.sync()).toMatchObject({ kind: "done" });
    expect(hub.main).toBe(before);

    phone.screen.composing = false;
    await phone.writer.compositionEnded();
    expect(phone.screen.open?.text).toBe(
      article(["一の直しの続き", "二", "三の直し"]),
    );
    await phone.writer.sync();
    const merged = article(["一の直しの続き", "二", "三の直し", "四"]);
    expect(hub.articles()).toEqual(new Map([[A, merged]]));
    expect(phone.screen.open?.text).toBe(merged);
  });

  it("終わりの合図が来なくても、次に開いた画面で合わせる", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    phone.screen.composing = true;
    write(hub, { [A]: article(["一", "二", "三の直し"]) });
    await phone.writer.sync();
    expect(phone.find(A)?.text).toBe(article());

    const next = await openPage(hub, { storage: phone.storage });
    expect(next.find(A)?.text).toBe(article(["一", "二", "三の直し"]));
  });

  it("本文が変わらなければ、待たずに欄を替える", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    phone.screen.composing = true;
    write(hub, { [A]: article(undefined, { title: "新しい題" }) });
    await phone.writer.sync();
    expect(phone.screen.open?.text).toBe(
      article(undefined, { title: "新しい題" }),
    );
  });

  it("控えになっても、本文は動かない", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    phone.screen.composing = true;
    write(hub, { [A]: article(["向こう", "二", "三"]) });
    // The screen throws when its body moves.
    await phone.writer.sync();
    expect(phone.reasons.at(-1)).toBe("copied");
    expect(phone.screen.composing).toBe(true);
  });
});

describe("公開と取り下げ", () => {
  it("確かめた文章に日付を入れ、[skip ci] の無いコミットで出す", async () => {
    const hub = repository();
    const phone = await openPage(hub);
    const made = await phone.writer.create(article());
    const slug = made.ok ? made.slug : "";
    const prepared = await phone.writer.prepareRelease("publish");
    if (!prepared.ok) throw new Error(prepared.stop.reason);
    const { release } = prepared;
    expect(release.view).toMatchObject({
      slug,
      kind: "publish",
      before: null,
      after: article(undefined, { published: "true" }),
      problems: [],
      unpublishedLinks: [],
    });
    expect(phone.writer.overview().activity).toBe("releasing");
    expect(await phone.writer.sync()).toBeNull();

    const before = hub.main;
    expect(await release.commit()).toEqual({ kind: "done" });
    expect(messages(hub, before)).toEqual([`${slug}\n`]);
    const text = article(undefined, {
      published: "true",
      date: "2026-12-25T00:00:00Z",
    });
    expect(hub.articles().get(slug)).toBe(text);
    expect(phone.screen.open?.text).toBe(text);
    expect(phone.find(slug)?.state).toBe("published");
    expect(phone.writer.overview().activity).toBe("idle");
    expect(await release.commit()).toMatchObject({ kind: "stopped" });
  });

  it("更新は直しを出し、取り下げは直しを下書きとして残す", async () => {
    const hub = repository({ [A]: out() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "直し"));
    expect(await phone.publish()).toEqual({ kind: "done" });
    expect(hub.articles().get(A)).toBe(out(["直し", "二", "三"]));

    phone.screen.type(replace("直し", "もっと直し"));
    expect(await phone.publish("withdraw")).toEqual({ kind: "done" });
    const text = hub.articles().get(A) ?? "";
    expect(isPublished(text)).toBe(false);
    expect(text).toContain("もっと直し");
    expect(phone.find(A)).toMatchObject({ state: "draft", unsent: false });
  });

  it("YAML が壊れていても、取り下げはできる", async () => {
    const broken = out().replace("tags: [日記]", "tags: [日記");
    const hub = repository({ [A]: broken });
    const phone = await openSynced(hub);
    expect(await phone.publish()).toMatchObject({ reason: "problems" });
    expect(await phone.publish("withdraw")).toEqual({ kind: "done" });
    expect(hub.articles().get(A)).toContain("published: false\n");
  });

  it("検査に通らない記事は、確かめる画面の前で止める", async () => {
    const hub = repository({ [A]: article(undefined, { title: '""' }) });
    const phone = await openSynced(hub);
    const before = hub.main;
    expect(await phone.publish()).toMatchObject({
      reason: "problems",
      view: { problems: [{ code: "title" }] },
    });
    expect(hub.main).toBe(before);
    expect(phone.writer.overview().activity).toBe("idle");
  });

  it("確かめる画面で Zenn を切り替えたら、もう一度検査した文章を出す", async () => {
    const hub = repository({
      [A]: article(undefined, { tags: "[技術]", emoji: "💻" }),
    });
    const phone = await openSynced(hub);
    const prepared = await phone.writer.prepareRelease("publish");
    if (!prepared.ok) throw new Error(prepared.stop.reason);
    phone.screen.type(replace("---\n\n", "zenn: true\n---\n\n"));
    expect(prepared.release.recheck().after).toContain("zenn: true\n");
    expect(prepared.release.view.after).toContain("zenn: true\n");
    expect(await prepared.release.commit()).toEqual({ kind: "done" });
    expect(hub.articles().get(A)).toContain("zenn: true\n");
  });

  it("確かめる間に main が進んだら、何も出さずに止める", async () => {
    const hub = repository({ [A]: out(), [B]: article() });
    const phone = await openSynced(hub);
    const pc = await openSynced(hub, A, { name: "pc" });
    phone.screen.type(replace("一", "直し"));
    const prepared = await phone.writer.prepareRelease("publish");
    if (!prepared.ok) throw new Error(prepared.stop.reason);
    await pc.publish("withdraw");
    const before = hub.main;
    expect(await prepared.release.commit()).toEqual({
      kind: "stopped",
      stop: { reason: "moved" },
    });
    expect(hub.main).toBe(before);
    expect(isPublished(hub.articles().get(A) ?? "")).toBe(false);
    // The author presses again, and is told that the button now means something else.
    expect(await phone.publish()).toEqual({
      reason: "turned",
      published: false,
    });
    expect(phone.screen.open?.text).toContain("直し");
  });

  it("動いている同期で控えになった記事や、取り下げられた記事は出さない", async () => {
    const hub = repository({ [A]: out(), [B]: article() });
    const phone = await openSynced(hub, B);
    phone.screen.type(replace("一", "手元"));
    write(hub, { [B]: article(["向こう"]) });
    const syncing = phone.writer.sync();
    expect(await phone.publish()).toEqual({ reason: "copied" });
    expect(await syncing).toMatchObject({ kind: "done" });

    await phone.edit(A, replace("一", "手元"));
    write(hub, { [A]: article() });
    void phone.writer.sync();
    expect(await phone.publish()).toEqual({
      reason: "turned",
      published: false,
    });
    expect([...hub.articles().values()].some(isPublished)).toBe(false);
  });

  it("届かない間は消せず、次の同期で結果が分かる", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    const { moveMain } = phone.github;
    phone.github.moveMain = async (commit) => {
      await moveMain(commit);
      return NO_ANSWER();
    };
    expect(await phone.publish()).toEqual({ kind: "checking" });
    expect(phone.find(A)).toMatchObject({ checking: "publish" });
    expect(await phone.writer.remove(A)).toEqual({
      ok: false,
      reason: "checking",
    });
    phone.screen.type((text) => `${text}\n四\n`);
    phone.github.moveMain = moveMain;
    expect(await phone.writer.sync()).toEqual({
      kind: "done",
      released: { slug: A, kind: "publish", out: true },
    });
    expect(phone.find(A)).toMatchObject({ checking: null, state: "edited" });
    expect(phone.screen.open?.text).toContain("四");
  });

  it("届かないまま main が進んだら、出なかったと分かる", async () => {
    const hub = repository({ [A]: article(), [B]: article() });
    const phone = await openSynced(hub);
    const { moveMain } = phone.github;
    phone.github.moveMain = NO_ANSWER;
    expect(await phone.publish()).toEqual({ kind: "checking" });
    write(hub, { [B]: article(["向こう"]) });
    phone.github.moveMain = moveMain;
    const syncing = phone.writer.sync();
    await phone.clock.pass(0);
    expect(await syncing).toEqual({
      kind: "done",
      released: { slug: A, kind: "publish", out: false },
    });
    expect(isPublished(hub.articles().get(A) ?? "")).toBe(false);
  });

  it.each<[string, GitHubFailure]>([
    ["鍵が使えない", { kind: "key" }],
    ["権限が無い", { kind: "permission" }],
    ["上限に達した", { kind: "limit", until: 0 }],
    ["規則で断られた", { kind: "refused", message: "Rule violations" }],
  ])("%sと断られたら、確かめています、にはしない", async (_, failure) => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    const { moveMain } = phone.github;
    phone.github.moveMain = failing(failure);
    expect(await phone.publish()).toEqual<ReleaseResult>({
      kind: "stopped",
      stop: { reason: "failed", problem: { from: "github", failure } },
    });
    expect(phone.find(A)?.checking).toBeNull();
    phone.github.moveMain = moveMain;
    await phone.writer.sync();
    expect(isPublished(hub.articles().get(A) ?? "")).toBe(false);
  });

  it("控えになった記事と、変換中の記事は出さない", async () => {
    const hub = repository({ [A]: article(), [B]: article() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    write(hub, { [A]: article(["向こう", "二", "三"]) });
    expect(await phone.publish()).toEqual({ reason: "copied" });

    await phone.writer.open(B);
    phone.screen.composing = true;
    write(hub, { [B]: article(["向こう", "二", "三"]) });
    expect(await phone.publish()).toEqual({ reason: "composing" });
    expect([...hub.articles().values()].some(isPublished)).toBe(false);
  });

  it("押した後の同期の途中で変換が終わっても、合わせていない記事は出さない", async () => {
    const hub = repository({ [A]: out(), [B]: article() });
    const phone = await openSynced(hub);
    phone.screen.composing = true;
    write(hub, { [A]: out(["一", "二", "三の直し"]) });
    await phone.writer.sync();
    write(hub, {
      [A]: article(["一", "二", "取り下げて直した三"]),
      // Gives the next sync something to send.
      [B]: article().replaceAll("\n", "\r\n"),
    });
    // The sync has left the article out by now, and what it held back is from the commit before.
    during(phone, "moveMain", async () => {
      phone.screen.composing = false;
      await phone.writer.compositionEnded();
    });
    expect(await phone.publish()).toEqual({ reason: "composing" });
    expect(await phone.publish()).toEqual({
      reason: "turned",
      published: false,
    });
    expect(phone.screen.open?.text).toContain("取り下げて直した三");
  });

  it("GitHub の版が読めない記事は出さない", async () => {
    const hub = repository({ [A]: out() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    hub.push([{ path: index(A), content: new Uint8Array([0xff, 0x41]) }]);
    const before = hub.main;
    expect(await phone.publish()).toEqual({ reason: "unreadable" });
    expect(hub.main).toBe(before);
  });

  it("GitHub で消えた記事と、開いていない記事は出さない", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    write(hub, { [A]: null });
    expect(await phone.publish()).toEqual({ reason: "deleted" });
    expect(await phone.publish()).toEqual({ reason: "no_article" });
  });

  it("GitHub と同じ文章なら、コミットを作らずに端末を揃える", async () => {
    const hub = repository({ [A]: out() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("published: true\n", ""));
    const before = hub.main;
    expect(await phone.publish()).toEqual({ kind: "unchanged" });
    expect(hub.main).toBe(before);
    expect(phone.screen.open?.text).toBe(out());
    expect(phone.find(A)).toMatchObject({ state: "published", unsent: false });
  });

  it("確かめる画面を閉じたら、何も出さずに同期へ戻る", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    const prepared = await phone.writer.prepareRelease("publish");
    if (!prepared.ok) throw new Error(prepared.stop.reason);
    expect(await phone.writer.prepareRelease("publish")).toEqual({
      ok: false,
      stop: { reason: "busy" },
    });
    expect(await phone.writer.remove(A)).toMatchObject({ reason: "busy" });
    prepared.release.cancel();
    expect(await prepared.release.commit()).toMatchObject({ kind: "stopped" });
    expect(await phone.writer.sync()).toMatchObject({ kind: "done" });
    expect(isPublished(hub.articles().get(A) ?? "")).toBe(false);
  });

  it("やり直すと、何も変えないコミットを [skip ci] なしで作る", async () => {
    const hub = repository({ [A]: out() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "直しかけ"));
    const before = hub.main;
    const tree = hub.commits.get(before)?.tree;
    expect(await phone.writer.rerun()).toEqual({ kind: "done" });
    expect(messages(hub, before)).toEqual(["rerun\n"]);
    expect(hub.commits.get(hub.main)?.tree).toBe(tree);
    expect(phone.find(A)?.state).toBe("edited");
  });
});

describe("公開した日の slug", () => {
  /** {@link A} when it goes out two days after it was made. */
  const NEXT = "20261227-aaaaaa";
  const DATE = "2026-12-27T00:00:00Z";
  const DAY = 24 * 60 * 60_000;
  /** What becomes of a draft when it goes out then. */
  const sent = (paragraphs?: readonly string[], fields = {}) =>
    article(paragraphs, { published: "true", date: DATE, ...fields });

  /** Opens a page two days after {@link A} was made. */
  async function openLater(
    hub: FakeGitHub,
    slug: string | null = A,
    options?: Parameters<typeof openPage>[1],
  ): Promise<Page> {
    const page = await openSynced(hub, slug, options);
    page.clock.time += 2 * DAY;
    return page;
  }

  async function prepare(page: Page) {
    const prepared = await page.writer.prepareRelease("publish");
    if (!prepared.ok) throw new Error(prepared.stop.reason);
    return prepared.release;
  }

  /** Lets the commit through, but not the answer. */
  function loseAnswer({ github }: Page): () => void {
    const { moveMain } = github;
    github.moveMain = async (commit) => {
      await moveMain(commit);
      return NO_ANSWER();
    };
    return () => {
      github.moveMain = moveMain;
    };
  }

  it("はじめて公開した日に替え、1 つのコミットでディレクトリごと移す", async () => {
    const hub = repository({ [A]: article(), [B]: article() });
    hub.push([
      { path: `articles/${A}/unused.png`, content: png("使っていない") },
      { path: `articles/${A}/notes/memo.txt`, content: "覚え書き" },
    ]);
    const files = hub.treeOf();
    const phone = await openLater(hub);
    const before = hub.main;
    expect(await phone.publish()).toEqual({ kind: "done", renamedTo: NEXT });
    expect(messages(hub, before)).toEqual([`${NEXT}\n`]);
    expect(hub.articles()).toEqual(
      new Map([
        [B, article()],
        [NEXT, sent()],
      ]),
    );
    const after = hub.treeOf();
    expect([...after.keys()].filter((path) => path.includes(A))).toEqual([]);
    for (const name of ["unused.png", "notes/memo.txt"]) {
      expect(after.get(`articles/${NEXT}/${name}`)).toEqual(
        files.get(`articles/${A}/${name}`),
      );
    }
  });

  it("日付は日本の日で決める", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    phone.clock.time = Date.parse("2026-12-26T15:00:00Z");
    expect(await phone.publish()).toMatchObject({ renamedTo: NEXT });
  });

  it("作った日に公開した記事の slug は、変わらない", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    const release = await prepare(phone);
    expect(release.view.publicSlug).toBe(A);
    expect(await release.commit()).toEqual({ kind: "done" });
    expect([...hub.articles().keys()]).toEqual([A]);
  });

  it("手で付けた slug は変えない", async () => {
    const slug = "my-first-article";
    const hub = repository({ [slug]: article() });
    const phone = await openLater(hub, slug);
    expect(await phone.publish()).toEqual({ kind: "done" });
    expect([...hub.articles().keys()]).toEqual([slug]);
  });

  it("公開した後は、更新しても、取り下げて出し直しても変えない", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openLater(hub);
    await phone.publish();
    phone.clock.time += DAY;
    phone.screen.type(replace("一", "直し"));
    expect(await phone.publish()).toEqual({ kind: "done" });
    expect(await phone.publish("withdraw")).toEqual({ kind: "done" });
    phone.clock.time += DAY;
    expect(await phone.publish()).toEqual({ kind: "done" });
    // Without its date, what the withdrawal has left still tells that it was out.
    await phone.publish("withdraw");
    phone.screen.type(replace(`date: ${DATE}\n`, ""));
    expect(await phone.publish()).toEqual({ kind: "done" });
    expect([...hub.articles().keys()]).toEqual([NEXT]);
  });

  it("公開中の記事に日付が無くても、更新で slug を変えない", async () => {
    const hub = repository({
      [A]: article(undefined, { published: "true" }),
    });
    const phone = await openLater(hub);
    phone.screen.type(replace("一", "直し"));
    expect(await phone.publish()).toEqual({ kind: "done" });
    expect(hub.articles().get(A)).toContain(`date: ${DATE}\n`);
  });

  it("新しい slug が GitHub で使われていたら、元の slug で公開する", async () => {
    const hub = repository({ [A]: article(), [NEXT]: article(["別"]) });
    const phone = await openLater(hub);
    expect(await phone.publish()).toEqual({ kind: "done" });
    expect(hub.articles()).toEqual(
      new Map([
        [A, sent()],
        [NEXT, article(["別"])],
      ]),
    );

    // A directory without an article counts too.
    const other = repository({ [A]: article() });
    other.push([{ path: `articles/${NEXT}/a/b.txt`, content: "" }]);
    const pc = await openLater(other);
    expect(await pc.publish()).toEqual({ kind: "done" });
    expect([...other.articles().keys()]).toEqual([A]);
  });

  it("新しい slug が端末で使われていたら、元の slug で公開する", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openLater(hub);
    const release = await prepare(phone);
    phone.clock.newSlug = () => NEXT;
    await phone.writer.create(article(["別"]));
    expect(await release.commit()).toEqual({ kind: "done" });
    expect(hub.articles()).toEqual(new Map([[A, sent()]]));
    expect(phone.texts()).toEqual({ [A]: sent(), [NEXT]: article(["別"]) });
  });

  it("押した端末では、写しも知らせも出さずに、新しい slug で続く", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openLater(hub);
    during(phone, "moveMain", () =>
      phone.screen.type((text) => `${text}\n四\n`),
    );
    await phone.publish();
    expect(phone.reasons).toEqual(["opened", "renamed"]);
    const text = sent(["一", "二", "三", "四"]);
    expect(phone.screen.open).toEqual({ slug: NEXT, text });
    expect(phone.texts()).toEqual({ [NEXT]: text });
    expect(phone.find(NEXT)).toMatchObject({ state: "edited" });
    await phone.publish();
    await phone.writer.sync();
    expect(hub.articles()).toEqual(new Map([[NEXT, text]]));
  });

  it("変換の途中でも、新しい slug で続く", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openLater(hub);
    const release = await prepare(phone);
    phone.screen.composing = true;
    await release.commit();
    expect(phone.screen.composing).toBe(true);
    expect(phone.screen.open).toEqual({ slug: NEXT, text: sent() });
  });

  it("画像は、同期の前でも新しい slug で読める", async () => {
    const hub = repository({ [A]: `${article()}\n![](photo.png)\n` });
    hub.push([{ path: `articles/${A}/photo.png`, content: png("写真") }]);
    const phone = await openLater(hub);
    await phone.publish();
    const { image } = await phone.writer.loadImage(NEXT, "photo.png");
    expect(await image?.bytes()).toEqual(png("写真"));
  });

  it("元の記事が付け替わっても、控えはそれを指し続ける", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    write(hub, { [A]: article(["向こう", "二", "三"]) });
    await phone.writer.sync();
    const copy = phone.screen.open?.slug ?? "";
    phone.clock.time += 2 * DAY;
    await phone.writer.open(A);
    await phone.publish();
    expect(phone.storage.contents.articles.get(copy)?.copyOf).toBe(NEXT);
  });

  it("返事が届かなくても、次の同期で同じ結果になる", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openLater(hub);
    const restore = loseAnswer(phone);
    expect(await phone.publish()).toEqual({ kind: "checking" });
    expect(phone.find(A)).toMatchObject({ checking: "publish" });
    expect(await phone.writer.remove(A)).toMatchObject({ reason: "checking" });
    phone.screen.type((text) => `${text}\n四\n`);
    restore();
    expect(await phone.writer.sync()).toEqual({
      kind: "done",
      released: { slug: NEXT, kind: "publish", out: true },
    });
    expect(phone.reasons).toEqual(["opened", "renamed"]);
    const text = sent(["一", "二", "三", "四"]);
    expect(phone.screen.open).toEqual({ slug: NEXT, text });
    expect(phone.texts()).toEqual({ [NEXT]: text });
  });

  it("返事を待つ間に画面が終わっても、記録から同じ結果になる", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openLater(hub);
    loseAnswer(phone);
    await phone.publish();
    const next = await openPage(hub, { storage: phone.storage });
    await next.writer.open(A);
    expect(await next.writer.sync()).toMatchObject({
      released: { slug: NEXT, out: true },
    });
    expect(next.texts()).toEqual({ [NEXT]: sent() });
    expect(next.reasons).toEqual(["opened", "renamed"]);
  });

  it("公開が止まったら、元の slug のまま何も変わらない", async () => {
    const hub = repository({ [A]: article(), [B]: article() });
    const phone = await openLater(hub);
    const release = await prepare(phone);
    write(hub, { [B]: article(["向こう"]) });
    expect(await release.commit()).toEqual({
      kind: "stopped",
      stop: { reason: "moved" },
    });
    expect(phone.screen.open).toEqual({ slug: A, text: article() });
    expect(hub.articles().get(A)).toBe(article());

    // The same when that is only found out in the next sync.
    const { moveMain } = phone.github;
    phone.github.moveMain = NO_ANSWER;
    expect(await phone.publish()).toEqual({ kind: "checking" });
    write(hub, { [B]: article(["もっと向こう"]) });
    phone.github.moveMain = moveMain;
    const syncing = phone.writer.sync();
    await phone.clock.pass(0);
    expect(await syncing).toMatchObject({
      released: { slug: A, out: false },
    });
    expect(phone.texts()[A]).toBe(article());
    expect(phone.reasons).toEqual(["opened"]);
  });

  it("ほかの端末は、開いている記事を新しい slug で開いたままにする", async () => {
    const hub = repository({ [A]: article() });
    const pc = await openSynced(hub, A, { name: "pc" });
    const phone = await openLater(hub);
    await phone.publish();
    const before = hub.main;
    await pc.writer.sync();
    expect(pc.reasons).toEqual(["opened", "renamed"]);
    expect(pc.screen.open).toEqual({ slug: NEXT, text: sent() });
    expect(pc.texts()).toEqual({ [NEXT]: sent() });
    expect(pc.find(NEXT)).toMatchObject({ state: "published", unsent: false });
    expect(hub.main).toBe(before);
  });

  it("ほかの端末の送っていない直しは、新しい slug の記事に合わさる", async () => {
    const hub = repository({ [A]: article() });
    const pc = await openSynced(hub, A, { name: "pc" });
    pc.screen.type(replace("三", "三の直し"));
    const phone = await openLater(hub);
    phone.screen.type(replace("一", "一の直し"));
    await phone.publish();
    await pc.writer.sync();
    const text = sent(["一の直し", "二", "三の直し"]);
    expect(pc.screen.open).toEqual({ slug: NEXT, text });
    expect(pc.texts()).toEqual({ [NEXT]: text });
    expect(pc.find(NEXT)?.state).toBe("edited");
    expect([...hub.articles().keys()]).toEqual([NEXT]);
  });

  it("ほかの端末の直しとぶつかったら、写しを作る", async () => {
    const hub = repository({ [A]: article() });
    const pc = await openSynced(hub, A, { name: "pc" });
    pc.screen.type(replace("一", "手元"));
    const phone = await openLater(hub);
    phone.screen.type(replace("一", "向こう"));
    await phone.publish();
    await pc.writer.sync();
    const copy = pc.screen.open?.slug ?? "";
    const text = article(["手元", "二", "三"], { title: "題（控え）" });
    expect(pc.reasons).toEqual(["opened", "renamed", "copied"]);
    expect(pc.texts()).toEqual({
      [NEXT]: sent(["向こう", "二", "三"]),
      [copy]: text,
    });
    expect(pc.storage.contents.articles.get(copy)?.copyOf).toBe(NEXT);
    expect(hub.articles().get(copy)).toBe(text);
  });

  it("ほかの端末で変換の途中なら、終わってから新しい slug の記事に合わせる", async () => {
    const hub = repository({ [A]: article() });
    const pc = await openSynced(hub, A, { name: "pc" });
    pc.screen.composing = true;
    const phone = await openLater(hub);
    phone.screen.type(replace("一", "一の直し"));
    await phone.publish();
    await pc.writer.sync();
    expect(pc.screen.open).toEqual({ slug: NEXT, text: article() });
    pc.screen.type((text) => `${text}\n四\n`);
    pc.screen.composing = false;
    await pc.writer.compositionEnded();
    expect(pc.screen.open?.text).toBe(sent(["一の直し", "二", "三", "四"]));
    expect(Object.keys(pc.texts())).toEqual([NEXT]);
  });

  it("前から合わせるのを待っている記事も、終わってから付け替える", async () => {
    const hub = repository({ [A]: article() });
    const pc = await openSynced(hub, A, { name: "pc" });
    pc.screen.composing = true;
    write(hub, { [A]: article(["一の直し", "二", "三"]) });
    await pc.writer.sync();
    const phone = await openLater(hub);
    await phone.publish();
    await pc.writer.sync();
    expect(Object.keys(pc.texts())).toEqual([A]);
    pc.screen.composing = false;
    await pc.writer.compositionEnded();
    await pc.writer.sync();
    const text = sent(["一の直し", "二", "三"]);
    expect(pc.screen.open).toEqual({ slug: NEXT, text });
    expect(pc.texts()).toEqual({ [NEXT]: text });
  });

  it("ほかの端末で消していても、公開された記事は戻る", async () => {
    const hub = repository({ [A]: article() });
    const pc = await openSynced(hub, A, { name: "pc" });
    const phone = await openLater(hub);
    await pc.writer.remove(A);
    await phone.publish();
    await pc.writer.sync();
    expect(pc.texts()).toEqual({ [NEXT]: sent() });
    expect([...hub.articles().keys()]).toEqual([NEXT]);
  });

  it("新しい slug を端末がすでに持っていたら、消えた記事として扱う", async () => {
    const hub = repository({ [A]: article(), [NEXT]: article(["別"]) });
    const pc = await openSynced(hub, A, { name: "pc" });
    pc.screen.type(replace("三", "三の直し"));
    write(hub, { [A]: null, [NEXT]: sent(["別"]) });
    await pc.writer.sync();
    expect(pc.texts()).toEqual({
      [A]: article(["一", "二", "三の直し"]),
      [NEXT]: sent(["別"]),
    });
    write(hub, { [A]: null });
    await pc.writer.sync();
    expect(pc.reasons.at(-1)).toBe("deleted");
  });

  it("押した後の同期でほかの端末の公開が分かったら、出さずにそう伝える", async () => {
    const hub = repository({ [A]: article() });
    const pc = await openSynced(hub, A, { name: "pc" });
    const phone = await openLater(hub);
    await phone.publish();
    expect(await pc.publish()).toEqual({ reason: "turned", published: true });
    expect(pc.screen.open?.slug).toBe(NEXT);
  });

  it("別の画面で公開した記事は、戻った画面でも新しい slug で開く", async () => {
    const hub = repository({ [A]: article() });
    const old = await openSynced(hub);
    const next = await openPage(hub, { storage: old.storage });
    next.clock.time += 2 * DAY;
    await next.writer.open(A);
    await next.publish();
    old.screen.type(replace("二", "古い画面"));
    await old.writer.take();
    expect(old.screen.open).toEqual({ slug: NEXT, text: sent() });
    const { [NEXT]: _, ...copies } = old.texts();
    expect(Object.values(copies)).toEqual([
      article(["一", "古い画面", "三"], { title: "題（控え）" }),
    ]);
  });

  it("書けなかったら元の slug の画面に戻し、次の同期で決着する", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openLater(hub);
    const { moveMain } = phone.github;
    const { update } = phone.store;
    phone.github.moveMain = async (commit) => {
      phone.github.moveMain = moveMain;
      phone.store.update = async (owner, slugs, change) => {
        phone.store.update = update;
        await update(owner, slugs, (state) => {
          change({ ...state, articles: new Map(state.articles) });
        });
        phone.screen.type((text) => `${text}\n四\n`);
        return { ok: false, failure: "full" };
      };
      return moveMain(commit);
    };
    expect(await phone.publish()).toMatchObject({ renamedTo: NEXT });
    expect(phone.screen.open).toEqual({
      slug: A,
      text: article(["一", "二", "三", "四"]),
    });
    await phone.writer.sync();
    const text = sent(["一", "二", "三", "四"]);
    expect(phone.texts()).toEqual({ [NEXT]: text });
  });

  it("確かめる間に日付が変わったら、押した時の日にする", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openLater(hub);
    const release = await prepare(phone);
    expect(release.view).toMatchObject({ slug: A, publicSlug: NEXT });
    phone.clock.time += DAY;
    const later = "20261228-aaaaaa";
    expect(await release.commit()).toEqual({ kind: "done", renamedTo: later });
    expect(hub.articles().get(later)).toContain("date: 2026-12-28T00:00:00Z\n");
  });

  it("古い版の画面には、消えた記事と来た記事に見える記録を残す", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openLater(hub);
    phone.github.moveMain = NO_ANSWER;
    await phone.publish();
    const { sending } = phone.storage.contents;
    const none = { sent: null, base: null, copy: null };
    expect(sending?.articles).toEqual([
      { slug: A, read: article(), ...none, renamedTo: NEXT },
      { slug: NEXT, read: null, sent: sent(), base: sent(), copy: null },
    ]);
    expect(sending?.release).toEqual({ slug: A, kind: "publish" });
  });
});

describe("2 つの画面", () => {
  it("別の画面が開いたら書かず、保存前の文章は控えにする", async () => {
    const hub = repository({ [A]: article() });
    const old = await openSynced(hub);
    const next = await openPage(hub, { storage: old.storage });
    await next.edit(A, replace("一", "新しい画面"));
    await next.writer.save();
    old.screen.type(replace("二", "古い画面"));
    expect(await old.writer.save()).toEqual({ ok: false, reason: "not_owner" });
    expect(await old.writer.save()).toEqual({ ok: false, reason: "not_owner" });
    expect(old.writer.overview().isOwner).toBe(false);

    await old.writer.take();
    expect(old.writer.overview().isOwner).toBe(true);
    const { [A]: text, ...copies } = old.texts();
    expect(text).toBe(article(["新しい画面", "二", "三"]));
    expect(Object.values(copies)).toEqual([
      article(["一", "古い画面", "三"], { title: "題（控え）" }),
    ]);
  });

  it("こちらで書くを押すと、保存前の文章を控えにして新しい版を出す", async () => {
    const hub = repository({ [A]: article() });
    const old = await openSynced(hub);
    const next = await openPage(hub, { storage: old.storage });
    await next.edit(A, replace("一", "新しい画面"));
    await next.writer.save();
    old.screen.type(replace("二", "古い画面"));
    await old.writer.take();
    expect(old.screen.open?.text).toBe(article(["新しい画面", "二", "三"]));
    expect(old.writer.overview().articles).toHaveLength(2);
  });

  it("別の画面から戻っても、前に始めた同期の続きは書かない", async () => {
    const hub = repository({ [A]: article() });
    const old = hub.main;
    const phone = await openSynced(hub);
    phone.github.readMain = async () => {
      // An old answer, which came before the other screen had sent its text.
      phone.github.readMain = hub.connect().readMain;
      const next = await openPage(hub, { storage: phone.storage });
      await next.edit(A, replace("一", "新しい画面"));
      await next.writer.sync();
      await phone.writer.take();
      return { ok: true, value: old };
    };
    expect(await phone.writer.sync()).toMatchObject({
      kind: "failed",
      problem: { from: "storage", failure: "not_owner" },
    });
    const text = article(["新しい画面", "二", "三"]);
    expect(phone.screen.open?.text).toBe(text);
    expect(phone.writer.overview().isOwner).toBe(true);
    await phone.writer.sync();
    expect(phone.texts()).toEqual({ [A]: text });
    expect(hub.articles().get(A)).toBe(text);
  });

  it("閉じて作り直しても、控えはできず、前のものは何もしない", async () => {
    const hub = repository({ [A]: article() });
    const { storage, screen, writer, clock, reasons } = await openSynced(hub);
    const options = { github: hub.connect(), store: storage.connect() };
    screen.type(replace("一", "手元"));
    await writer.close();
    const next = createWriter({ ...options, screen, clock });
    await next.take();
    expect(next.overview().articles).toHaveLength(1);
    expect(reasons).toEqual(["opened"]);

    screen.type(replace("手元", "手元の続き"));
    writer.typed();
    writer.wake();
    expect(await writer.save()).toEqual({ ok: false, reason: "not_owner" });
    expect(await writer.sync()).toMatchObject({ kind: "failed" });
    await clock.pass(600_000);
    expect(storage.contents.articles.size).toBe(1);
    expect(await next.sync()).toMatchObject({ kind: "done" });
    expect(hub.articles()).toEqual(
      new Map([[A, article(["手元の続き", "二", "三"])]]),
    );
  });

  it("書けなかったら画面を戻し、間に打った文字は残す", async () => {
    const hub = repository({ [A]: article(), [B]: article(["別の記事"]) });
    const phone = await openSynced(hub);
    const { update } = phone.store;
    let fails = true;
    phone.store.update = async (owner, slugs, change) => {
      if (!fails) return update(owner, slugs, change);
      const result = await update(owner, slugs, (state) => {
        change({ ...state, articles: new Map(state.articles) });
      });
      if (!result.ok) return result;
      phone.screen.type((text) => `${text}\n四\n`);
      return { ok: false, failure: "full" };
    };
    phone.screen.type(replace("一", "保存前の一"));
    expect(await phone.writer.open(B)).toEqual({ ok: false, reason: "full" });
    expect(phone.writer.overview().storage).toBe("full");
    expect(phone.reasons.at(-1)).toBe("restored");
    // What was typed into the other article cannot be written there. It must not replace this one.
    const both = `${article(["保存前の一", "二", "三"])}\n四\n`;
    expect(phone.screen.open).toEqual({ slug: A, text: both });
    expect(await phone.writer.create()).toMatchObject({ ok: false });
    expect(phone.screen.open).toEqual({ slug: A, text: `${both}\n四\n` });

    fails = false;
    await phone.writer.sync();
    expect(phone.writer.overview().storage).toBeNull();
    expect(Object.keys(phone.texts()).sort()).toEqual([A, B]);
  });
});

describe("画像", () => {
  /** Adds an image to the open article. */
  async function paste(page: Page, bytes: Uint8Array): Promise<string> {
    const added = await page.writer.addImage(bytes);
    if (!added.ok) throw new Error(added.reason);
    page.screen.type((text) => `${text}\n![](${added.name})\n`);
    return added.name;
  }

  it("中身から名前を付け、本文と同じコミットで送る", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    const name = await paste(phone, png("一枚目"));
    expect(name).toMatch(/^[0-9a-f]{12}\.png$/);
    expect(await phone.writer.addImage(png("一枚目"))).toEqual({
      ok: true,
      name,
    });
    expect(await phone.writer.addImage(new Uint8Array([1, 2]))).toEqual({
      ok: false,
      reason: "not_image",
    });
    const before = hub.main;
    await phone.writer.sync();
    expect(messages(hub, before)).toEqual([auto(A)]);
    expect(hub.treeOf().has(`articles/${A}/${name}`)).toBe(true);
    expect(phone.storage.contents.images.get(name)?.inMain).toBe(false);
    await phone.writer.sync();
    expect(phone.storage.contents.images.get(name)?.inMain).toBe(true);
  });

  it("更新のコミットに、足した画像を入れる", async () => {
    const hub = repository({ [A]: out() });
    const phone = await openSynced(hub);
    const name = await paste(phone, png("一枚目"));
    await phone.writer.sync();
    expect(hub.treeOf().has(`articles/${A}/${name}`)).toBe(false);
    expect(await phone.publish()).toEqual({ kind: "done" });
    expect(hub.treeOf().has(`articles/${A}/${name}`)).toBe(true);
  });

  it("確かめた後に画像がどこにも無くなったら、出さない", async () => {
    const hub = repository({ [A]: article(), [B]: out() });
    const phone = await openSynced(hub);
    const name = await paste(phone, png("一枚目"));
    await phone.writer.sync();
    const pc = await openSynced(hub, B, { name: "pc" });
    pc.screen.type((text) => `${text}\n![](${name})\n`);
    const prepared = await pc.writer.prepareRelease("publish");
    if (!prepared.ok) throw new Error(prepared.stop.reason);
    const { createTree } = pc.github;
    pc.github.createTree = async (base, changes) => {
      pc.github.createTree = createTree;
      const isWhole = changes.some(({ path }) => path.endsWith(name));
      return isWhole ? NO_BLOB() : createTree(base, changes);
    };
    pc.github.readBytes = failing({ kind: "missing" });
    const before = hub.main;
    expect(await prepared.release.commit()).toEqual({
      kind: "stopped",
      stop: { reason: "image_missing", names: [name] },
    });
    expect(hub.main).toBe(before);
  });

  it("使われないうちに GitHub が消した画像は、送り直す", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    const name = await paste(phone, png("一枚目"));
    const { createCommit } = phone.github;
    phone.github.createCommit = NO_ANSWER;
    expect(await phone.writer.sync()).toMatchObject({ kind: "failed" });
    expect(phone.storage.contents.images.get(name)?.sha).not.toBeNull();
    hub.collectGarbage();
    phone.github.createCommit = createCommit;
    expect(await phone.writer.sync()).toMatchObject({ kind: "done" });
    expect(hub.treeOf().has(`articles/${A}/${name}`)).toBe(true);
  });

  it("段落を移した記事に、付けた名前の画像だけを補う", async () => {
    const hub = repository({ [A]: article(), [B]: article() });
    const phone = await openSynced(hub);
    const name = await paste(phone, png("一枚目"));
    await phone.writer.sync();
    hub.push([{ path: `articles/${A}/photo.png`, content: png("vim の写真") }]);

    const pc = await openSynced(hub, B, { name: "pc" });
    const line = `\n![](${name})\n\n![](photo.png)\n`;
    pc.screen.type((text) => text + line);
    expect(await pc.writer.sync()).toMatchObject({ kind: "done" });
    expect(hub.articles().get(B)).toContain(line);
    expect(hub.treeOf().has(`articles/${B}/${name}`)).toBe(true);
    expect(hub.treeOf().has(`articles/${B}/photo.png`)).toBe(false);
    expect(await pc.publish()).toMatchObject({
      reason: "problems",
      view: { problems: [{ code: "image_missing" }] },
    });
  });

  it("控えには、元の記事の photo.png も入れる", async () => {
    const photo = "\n![](photo.png)\n";
    const hub = repository({ [A]: article() + photo });
    hub.push([{ path: `articles/${A}/photo.png`, content: png("写真") }]);
    const phone = await openSynced(hub);
    phone.screen.type(replace("一", "手元"));
    write(hub, { [A]: article(["向こう", "二", "三"]) + photo });
    await phone.writer.sync();
    const slug = phone.screen.open?.slug;
    expect(hub.treeOf().get(`articles/${slug}/photo.png`)).toEqual(
      hub.treeOf().get(`articles/${A}/photo.png`),
    );
  });

  it("端末に無い画像は GitHub から 1 度だけ読む", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    const name = await paste(phone, png("一枚目"));
    await phone.writer.sync();

    const pc = await openSynced(hub, A, { name: "pc" });
    const readBytes = vi.spyOn(pc.github, "readBytes");
    const [one, two] = await Promise.all([
      pc.writer.loadImage(A, name),
      pc.writer.loadImage(A, name),
    ]);
    expect(await one.image?.bytes()).toEqual(png("一枚目"));
    expect(one.image?.type).toBe("image/png");
    expect(two.image?.size).toBe(one.image?.size);
    const next = await openPage(hub, { name: "pc", storage: pc.storage });
    next.github.readBytes = readBytes;
    expect((await next.writer.loadImage(A, name)).problem).toBeNull();
    expect(readBytes).toHaveBeenCalledTimes(1);

    // The one who added it has it, also before it is sent and without a network.
    const added = await paste(phone, png("二枚目"));
    phone.github.readBytes = NO_ANSWER;
    expect((await phone.writer.loadImage(A, added)).image).not.toBeNull();
  });

  it("画像が読めないときは、理由を返す", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    const name = await paste(phone, png("一枚目"));
    await phone.writer.sync();
    const pc = await openSynced(hub, A, { name: "pc" });
    expect(await pc.writer.loadImage(A, "photo.png")).toEqual({
      image: null,
      problem: { from: "github", failure: { kind: "missing" } },
    });
    const { readBytes } = pc.github;
    pc.github.readBytes = NO_ANSWER;
    expect(await pc.writer.loadImage(A, name)).toEqual({
      image: null,
      problem: { from: "github", failure: { kind: "unreachable" } },
    });
    pc.github.readBytes = readBytes;
    // Without room it is shown all the same, and not loaded for each time it is shown.
    pc.store.writeImage = async () => ({ ok: false, failure: "full" });
    const asked = vi.spyOn(pc.github, "readBytes");
    await pc.writer.loadImage(A, name);
    expect((await pc.writer.loadImage(A, name)).image).not.toBeNull();
    expect(asked).toHaveBeenCalledTimes(1);
  });
});

describe("リポジトリが作り直されたとき", () => {
  /** A device with a draft, a published article with an unsent change, and an image. */
  async function remade() {
    const hub = repository({ [A]: article(), [B]: out() });
    const phone = await openSynced(hub);
    const added = await phone.writer.addImage(png("一枚目"));
    const name = added.ok ? added.name : "";
    phone.screen.type((text) => `${text}\n![](${name})\n`);
    await phone.writer.sync();
    await phone.edit(B, replace("一", "直しかけ"));
    await phone.writer.sync();
    hub.remake(false);
    const before = hub.main;
    expect(await phone.writer.sync()).toMatchObject({ kind: "recreated" });
    expect(hub.main).toBe(before);
    expect(phone.writer.overview().articles).toHaveLength(2);
    return { hub, phone, name };
  }

  it("端末の原稿を送ると、全部が下書きとして入る", async () => {
    const { hub, phone, name } = await remade();
    expect(phone.storage.contents.images.get(name)?.inMain).toBe(true);
    expect(await phone.writer.startOver("send_mine")).toMatchObject({
      kind: "done",
    });
    const texts = hub.articles();
    expect([...texts.keys()].sort()).toEqual([A, B]);
    expect(texts.get(B)).toContain("直しかけ");
    expect([...texts.values()].some(isPublished)).toBe(false);
    expect(hub.treeOf().has(`articles/${A}/${name}`)).toBe(true);
    expect(phone.writer.overview().unsent).toBe(0);
  });

  it("GitHub に合わせると、送っていない直しのある記事だけが下書きで残る", async () => {
    const { hub, phone } = await remade();
    await phone.writer.startOver("follow_github");
    expect(Object.keys(phone.texts())).toEqual([B]);
    expect(hub.articles().get(B)).toContain("直しかけ");
    expect(isPublished(hub.articles().get(B) ?? "")).toBe(false);
  });

  it("動いている同期があれば、終わってから始める", async () => {
    const { hub, phone } = await remade();
    const syncing = phone.writer.sync();
    const started = phone.writer.startOver("send_mine");
    expect(await syncing).toMatchObject({ kind: "recreated" });
    expect(await started).toMatchObject({ kind: "done" });
    expect(hub.articles().size).toBeGreaterThan(0);
  });

  it("変換の途中では始めない", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openSynced(hub);
    phone.screen.composing = true;
    write(hub, { [A]: article(["向こう"]) });
    await phone.writer.sync();
    hub.remake(false);
    expect(await phone.writer.startOver("send_mine")).toBeNull();
    expect(hub.articles().size).toBe(0);
  });
});

describe("知らせ", () => {
  it("まとめて 1 回だけ知らせ、そのとき新しい状態が読める", async () => {
    const hub = repository({ [A]: article(), [B]: article() });
    const phone = await openPage(hub);
    await phone.clock.pass(50);
    const seen: number[] = [];
    const end = phone.writer.subscribe(() =>
      seen.push(phone.writer.overview().articles.length),
    );
    expect(phone.writer.overview()).toBe(phone.writer.overview());
    await phone.writer.sync();
    expect(seen).toEqual([]);
    await phone.clock.pass(50);
    expect(seen).toEqual([2]);
    await phone.clock.pass(1000);
    expect(seen).toEqual([2]);
    end();
    await phone.writer.create();
    await phone.clock.pass(50);
    expect(seen).toEqual([2]);
  });

  it("失敗を出し、鍵の失敗のほかは、自分でもう一度送る", async () => {
    const hub = repository({ [A]: article() });
    const phone = await openPage(hub);
    const until = phone.clock.now() + 5 * 60_000;
    const { readMain } = phone.github;
    phone.github.readMain = failing({ kind: "limit", until });
    phone.writer.wake();
    await phone.clock.pass(0);
    expect(phone.writer.overview()).toMatchObject({
      lastSync: { kind: "failed", problem: { failure: { kind: "limit" } } },
    });
    phone.github.readMain = readMain;
    await phone.clock.pass(5 * 60_000);
    expect(phone.writer.overview()).toMatchObject({
      lastSync: { kind: "done" },
    });
    phone.github.readMain = failing({ kind: "key" });
    phone.writer.wake();
    await phone.clock.pass(0);
    phone.github.readMain = readMain;
    await phone.clock.pass(60 * 60_000);
    expect(phone.writer.overview()).toMatchObject({
      lastSync: { kind: "failed", problem: { failure: { kind: "key" } } },
    });
  });
});
