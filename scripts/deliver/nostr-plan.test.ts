import type { EventTemplate, NostrEvent } from "nostr-tools/pure";
import { describe, expect, it } from "vitest";
import { FakeStore } from "../../src/lib/nostr/fake-nostr";
import { article, fakeSign } from "./fake-deliver";
import {
  type ConvertBody,
  type DesiredPost,
  desiredPosts,
  judgeNostr,
  type NostrPlan,
  planNostr,
  type RelayState,
} from "./nostr-plan";
import { unknownWithdrawals } from "./withdrawals";

const PUBKEY = "a".repeat(64);
const A = "20261225-aaaaaa";
const B = "20261225-bbbbbb";
const NOW = 10_000;

const asIs: ConvertBody = (body) => ({ ok: true, markdown: body });

const desired = (slug: string, body = "本文"): DesiredPost =>
  desiredPosts([article(slug, { body })], asIs).posts[0];

const post = (slug: string, at: number, body?: string): NostrEvent => {
  const { tags, content } = desired(slug, body);
  return fakeSign({ kind: 30023, created_at: at, tags, content }, PUBKEY);
};

const deletion = (slug: string, at: number): NostrEvent =>
  fakeSign(
    {
      kind: 5,
      created_at: at,
      tags: [["a", `30023:${PUBKEY}:${slug}`]],
      content: "",
    },
    PUBKEY,
  );

const foreign = (slug: string, at: number, tags: string[][] = []): NostrEvent =>
  fakeSign(
    { kind: 30023, created_at: at, tags: [["d", slug], ...tags], content: "" },
    PUBKEY,
  );

const state = (
  relay: string,
  posts: NostrEvent[] = [],
  deletions: NostrEvent[] = [],
): RelayState => ({ relay, posts, deletions });

const plan = (
  posts: DesiredPost[],
  states: RelayState[],
  failed: string[] = [],
) =>
  planNostr({
    pubkey: PUBKEY,
    posts,
    failed,
    states,
    now: new Date(NOW * 1000),
  });

/** The sends in short: what, for which article, to which relays, and the time of the event. */
const brief = ({ sends }: NostrPlan) =>
  sends.map((send) => [
    "event" in send ? "again" : send.type,
    send.slug,
    send.relays.join(),
    "event" in send ? send.event.created_at : send.template.created_at,
  ]);

describe("desiredPosts", () => {
  it("記事の URL を r タグに入れ、変えた本文を使う", () => {
    const { posts } = desiredPosts([article(A)], (body) => ({
      ok: true,
      markdown: body.replace("本文", "変えた本文"),
    }));
    expect(posts[0].tags).toEqual([
      ["d", A],
      ["title", `${A} の題`],
      ["published_at", "1798156800"],
      ["summary", "要約"],
      ["t", "技術"],
      ["r", `https://ikili.pro/blog/${A}`],
    ]);
    expect(posts[0].content).toBe("\n変えた本文\n");
  });

  it("変えられない記事と、1 回で送れない大きさの記事は failed に入れる", () => {
    const articles = [article(A), article(B, { body: "あ".repeat(30_000) })];
    expect(desiredPosts(articles, asIs).failed).toEqual([B]);
    expect(
      desiredPosts(articles, () => ({ ok: false, message: "" })).failed,
    ).toEqual([A, B]);
  });
});

describe("planNostr の送る決まり", () => {
  it("どこにも無い記事は、新しく署名して全部に送る", () => {
    const result = plan([desired(A)], [state("x"), state("y")]);
    expect(brief(result)).toEqual([["post", A, "x,y", NOW]]);
    expect(result.published).toEqual([{ slug: A, held: false }]);
  });

  it("同じ中身を持つリレーには送らない", () => {
    const result = plan([desired(A)], [state("x", [post(A, 100)])]);
    expect(result.sends).toEqual([]);
    expect(result.published).toEqual([{ slug: A, held: true }]);
  });

  it("ほかのリレーにある署名済みの投稿を使い回す", () => {
    const signed = post(A, 100);
    const states = [state("x", [signed]), state("y", [post(A, 99, "古い")])];
    const result = plan([desired(A)], states);
    expect(brief(result)).toEqual([["again", A, "y", 100]]);
    expect(result.sends[0]).toMatchObject({ event: signed });
  });

  it("送り先の投稿のほうが新しければ、それより新しく署名する", () => {
    const newer = post(A, NOW + 50, "古い");
    const states = [state("x", [post(A, 100)]), state("y", [newer])];
    expect(brief(plan([desired(A)], states))).toEqual([
      ["post", A, "y", NOW + 51],
    ]);
  });

  it("読めたどれかの kind 5 が新しければ、使い回さずに署名する", () => {
    const states = [
      state("x", [post(A, 100)]),
      state("y"),
      state("z", [post(A, 100)], [deletion(A, NOW + 5)]),
    ];
    expect(brief(plan([desired(A)], states))).toEqual([
      ["post", A, "y", NOW + 6],
    ]);
  });

  it("e タグで投稿を名指しした kind 5 も、その記事の削除とみなす", () => {
    const signed = post(A, 100);
    const byId = fakeSign(
      { kind: 5, created_at: 90, tags: [["e", signed.id]], content: "" },
      PUBKEY,
    );
    const states = [state("x", [signed], [byId]), state("y")];
    expect(brief(plan([desired(A)], states))).toEqual([["post", A, "y", NOW]]);
    expect(plan([], [states[0]]).sends).toEqual([]);
  });

  it("同じ d は新しいもの、同じ秒なら id の小さいものを使う", () => {
    const [small, large] = [post(A, 100, "甲"), post(A, 100, "乙")].sort(
      (a, b) => (a.id < b.id ? -1 : 1),
    );
    const wanted = {
      slug: A,
      tags: small.tags,
      content: small.content,
    };
    for (const posts of [
      [small, large],
      [large, small],
      [post(A, 50, "古い"), small],
    ]) {
      expect(plan([wanted], [state("x", posts)]).sends).toEqual([]);
    }
  });

  it("一度に署名するものは、1 秒ずつずらす", () => {
    const states = [state("x", [post("20261225-cccccc", 100)])];
    const result = plan([desired(A), desired(B)], states);
    expect(brief(result)).toEqual([
      ["post", A, "x", NOW],
      ["post", B, "x", NOW + 1],
      ["deletion", "20261225-cccccc", "x", NOW + 2],
    ]);
  });

  it("Nostr の形にできない記事は、送りも消しもしない", () => {
    const result = plan([], [state("x", [post(A, 100)])], [A]);
    expect(result.sends).toEqual([]);
    expect(result.withdrawn).toEqual([]);
  });
});

describe("planNostr の消す決まり", () => {
  it("公開中でない記事を持つリレーにだけ、投稿より新しい kind 5 を送る", () => {
    const states = [state("x", [post(A, NOW + 9)]), state("y")];
    const result = plan([], states);
    expect(brief(result)).toEqual([["deletion", A, "x", NOW + 10]]);
    expect(result.withdrawn).toEqual([A]);
  });

  it("その投稿より新しい kind 5 を持つリレーには送らず、消さないリレーとして返す", () => {
    const states = [state("x", [post(A, 100)], [deletion(A, 100)])];
    const result = plan([], states);
    expect(result.sends).toEqual([]);
    expect(result.keepers).toEqual(["x"]);
  });

  it("kind 5 が投稿より古ければ送る", () => {
    const states = [state("x", [post(A, 100)], [deletion(A, 99)])];
    expect(plan([], states).withdrawn).toEqual([A]);
  });
});

describe("ほかの道具の投稿", () => {
  it.each([
    ["r タグが無い", []],
    ["r がトップを指す", [["r", "https://ikili.pro/"]]],
    ["r が別の記事を指す", [["r", `https://ikili.pro/blog/${B}`]]],
    ["r の後ろに続きがある", [["r", `https://ikili.pro/blog/${A}/`]]],
  ])("%s 投稿は消さない", (_, tags) => {
    const result = plan([], [state("x", [foreign(A, 100, tags)])]);
    expect(result.sends).toEqual([]);
    expect(result.foreign).toEqual([]);
  });

  it("どれかのリレーで d が重なったら、その記事を送りも消しもせずに知らせる", () => {
    const states = [
      state("x", [foreign(A, 100)]),
      state("y", [post(A, 90)]),
      state("z"),
    ];
    for (const posts of [[], [desired(A)]]) {
      const result = plan(posts, states);
      expect(result.sends).toEqual([]);
      expect(result.foreign).toEqual([A]);
    }
  });
});

describe("judgeNostr", () => {
  it("公開中の記事は、どれか 1 つのリレーが持てば成功", () => {
    const result = plan([desired(A)], [state("x"), state("y")]);
    expect(judgeNostr(result, (_, relay) => relay === "x").missing).toEqual([]);
    expect(judgeNostr(result, () => false).missing).toEqual([A]);
  });

  it("取り下げた記事は、持つリレーの全部が kind 5 を受け取れば成功", () => {
    const states = [state("x", [post(A, 1)]), state("y", [post(A, 1)])];
    const result = plan([], states);
    expect(judgeNostr(result, () => true).remaining).toEqual([]);
    expect(judgeNostr(result, (_, relay) => relay === "x").remaining).toEqual([
      A,
    ]);
  });
});

/** Mulberry32: the same seed gives the same numbers from 0 to 1. */
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * One history of publishing, withdrawing and deliveries that fail in parts, then two quiet
 * deliveries. Returns what is wrong after that.
 */
function simulate(seed: number): string[] {
  const next = random(seed);
  const chance = (p: number) => next() < p;
  const stores = {
    good1: new FakeStore(),
    good2: new FakeStore(),
    refuses: new FakeStore({ refuses: true }),
    keeps: new FakeStore({ keeps: true }),
  };
  const theirs = foreign("theirs", 1, [["r", "https://ikili.pro/blog/"]]);
  stores.good1.take(theirs);
  let clock = 1000;
  const site = new Map<string, DesiredPost>();
  const ever = new Set<string>();

  /** One delivery. Returns whether it succeeded, and how many events relays took. */
  const deliver = (quiet: boolean): { ok: boolean; sent: number } => {
    clock += Math.floor(next() * 3);
    const read = Object.entries(stores).filter(() => quiet || !chance(0.2));
    const result = planNostr({
      pubkey: PUBKEY,
      posts: [...site.values()],
      failed: [],
      states: read.map(([relay, { posts, deletions }]) =>
        state(relay, posts, [...deletions]),
      ),
      now: new Date(clock * 1000),
    });
    if (unknownWithdrawals(result.withdrawn, ever).length > 0) {
      return { ok: false, sent: 0 };
    }
    const accepted = new Set<string>();
    const signerRuns = quiet || !chance(0.15);
    let sent = 0;
    for (const [i, send] of result.sends.entries()) {
      const template: EventTemplate | undefined =
        "template" in send ? send.template : undefined;
      if (template && !signerRuns) continue;
      const event =
        "event" in send ? send.event : fakeSign(send.template, PUBKEY);
      for (const relay of send.relays) {
        if (!quiet && chance(0.15)) continue;
        const store = stores[relay as keyof typeof stores];
        if (!store.options.refuses) sent += 1;
        if (store.take(event) === null) accepted.add(`${i} ${relay}`);
      }
    }
    const outcome = judgeNostr(result, (send, relay) =>
      accepted.has(`${result.sends.indexOf(send)} ${relay}`),
    );
    const { missing, remaining } = outcome;
    return {
      ok: read.length > 0 && !missing.length && !remaining.length,
      sent,
    };
  };

  for (let i = 3 + Math.floor(next() * 12); i > 0; i--) {
    const slug = chance(0.5) ? A : B;
    if (chance(0.45)) {
      site.set(slug, desired(slug, chance(0.5) ? "甲" : "乙"));
      ever.add(slug);
    } else if (chance(0.5)) {
      site.delete(slug);
    }
    if (chance(0.7)) deliver(false);
  }
  deliver(true);
  const settled = deliver(true);
  const again = deliver(true);

  const problems: string[] = [];
  if (!settled.ok || !again.ok) problems.push("揃っているのに失敗");
  if (again.sent > 0) problems.push("変わりが無いのに送る");
  for (const store of [stores.good1, stores.good2]) {
    for (const slug of [A, B]) {
      const held = store.posts.find((event) => event.tags[0][1] === slug);
      if (held?.content !== site.get(slug)?.content) {
        problems.push("公開中の記事と違う");
      }
    }
  }
  const before = JSON.stringify(Object.values(stores));
  ever.clear();
  site.clear();
  deliver(true);
  if (JSON.stringify(Object.values(stores)) !== before) {
    problems.push("履歴が空なのに消す");
  }
  if (!stores.good1.posts.includes(theirs)) {
    problems.push("ほかの道具の投稿を消す");
  }
  return problems;
}

describe("無作為に並べた公開、取り下げ、途中で失敗する配信", () => {
  it("落ち着いた後は、どの正常なリレーも公開中の記事と同じで、もう何も送らない", () => {
    const wrong = new Map<string, number>();
    for (let seed = 1; seed <= 3000; seed++) {
      for (const problem of simulate(seed)) {
        if (!wrong.has(problem)) wrong.set(problem, seed);
      }
    }
    // Each problem with the first seed that shows it.
    expect([...wrong]).toEqual([]);
  });
});
