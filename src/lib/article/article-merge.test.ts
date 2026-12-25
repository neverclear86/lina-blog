import { describe, expect, it } from "vitest";
import { makeCopy, mergeArticle } from "./article-merge";
import {
  getField,
  isPublished,
  normalizeArticleText,
  readArticle,
} from "./article-text";

/** An article with a line for each field of `fields`, and `paragraphs` as its body. */
function article(
  fields: Record<string, string>,
  paragraphs: readonly string[] = ["一", "二", "三"],
): string {
  const yaml = Object.entries(fields).map(([name, v]) => `${name}: ${v}\n`);
  return `---\n${yaml.join("")}---\n\n${paragraphs.join("\n\n")}\n`;
}

const FIELDS = { title: "題", tags: "[日記]" };
const BASE = article(FIELDS);

describe("mergeArticle", () => {
  const mine = article({ ...FIELDS, title: "手元" });
  const theirs = article({ ...FIELDS, title: "向こう" });

  it.each<[string, (string | null)[], string | null]>([
    ["どちらも変わっていない", [BASE, BASE, BASE], BASE],
    ["GitHub だけが変わった", [BASE, BASE, theirs], theirs],
    ["GitHub だけが消した", [BASE, BASE, null], null],
    ["手元だけが変わった", [BASE, mine, BASE], mine],
    ["手元だけが消した", [BASE, null, BASE], null],
    ["両方が同じに変えた", [BASE, mine, mine], mine],
    ["両方が消した", [BASE, null, null], null],
    ["手元で作った", [null, mine, null], mine],
    ["GitHub で作られた", [null, null, theirs], theirs],
    ["手元が消し、GitHub が変えた", [BASE, null, theirs], theirs],
  ])("%s", (_, [b, m, t], text) => {
    expect(mergeArticle(b, m, t)).toEqual({ ok: true, text });
  });

  it("手元が変えて GitHub が消したら、下書きにして残す", () => {
    const published = article({ ...FIELDS, published: "true" });
    expect(mergeArticle(published, `${published}\n四\n`, null)).toEqual({
      ok: true,
      text: `${BASE}\n四\n`,
    });
    const broken = article({ title: "[", published: "true" });
    expect(mergeArticle(BASE, broken, null)).toEqual({
      ok: true,
      text: article({ title: "[" }),
    });
  });

  it("土台が無く、両方にあって違えば、ぶつかる", () => {
    expect(mergeArticle(null, mine, theirs)).toEqual({ ok: false });
    expect(mergeArticle(null, mine, mine)).toEqual({ ok: true, text: mine });
  });

  it("改行と末尾の空行と BOM の違いは、変わったとみなさない", () => {
    const crlf = `\ufeff${BASE.replaceAll("\n", "\r\n")}\r\n\r\n`;
    expect(mergeArticle(BASE, crlf, theirs)).toEqual({
      ok: true,
      text: theirs,
    });
  });

  it("別の項目と別の段落の変更を合わせ、並びは GitHub に合わせる", () => {
    expect(
      mergeArticle(
        BASE,
        article({ ...FIELDS, title: "手元", emoji: "🐈" }, ["一!", "二", "三"]),
        article({ tags: "[技術]", date: "2026-01-01", title: "題" }, [
          "一",
          "二",
          "三!",
        ]),
      ),
    ).toEqual({
      ok: true,
      text: article(
        { tags: "[技術]", date: "2026-01-01", title: "手元", emoji: "🐈" },
        ["一!", "二", "三!"],
      ),
    });
  });

  it("片方が消した項目は消え、片方が消してもう片方が変えた項目はぶつかる", () => {
    const base = article({ ...FIELDS, emoji: "🐈" });
    expect(mergeArticle(base, BASE, `${base}\n四\n`)).toEqual({
      ok: true,
      text: `${BASE}\n四\n`,
    });
    expect(
      mergeArticle(base, BASE, article({ ...FIELDS, emoji: "🐕" })),
    ).toEqual({ ok: false });
  });

  it("同じ項目、同じ段落を違う形に変えたら、ぶつかる", () => {
    expect(mergeArticle(BASE, mine, theirs)).toEqual({ ok: false });
    expect(
      mergeArticle(
        BASE,
        article(FIELDS, ["一", "二a", "三"]),
        article(FIELDS, ["一", "二b", "三"]),
      ),
    ).toEqual({ ok: false });
  });

  it("両方で変えた date と published は、GitHub のものにする", () => {
    const base = article({ ...FIELDS, date: "2026-01-01", published: "true" });
    const local = article({
      ...FIELDS,
      date: "2026-01-02",
      published: "maybe",
    });
    const remote = article({
      ...FIELDS,
      date: "2026-01-03",
      published: "false",
    });
    expect(mergeArticle(base, local, remote)).toEqual({
      ok: true,
      text: remote,
    });
    expect(mergeArticle(base, local, BASE)).toEqual({ ok: true, text: BASE });
  });

  it("コメントの違いも黙って捨てず、空行の違いではぶつからない", () => {
    const base = "---\ntitle: a\nemoji: b\n---\nx\n";
    const local = "---\n# メモ\n\ntitle: a\n\nemoji: b\n\n---\nx\n";
    const remote = "---\ntitle: a\nemoji: c\n# 終わり\n---\nx\n";
    expect(mergeArticle(base, local, remote)).toEqual({
      ok: true,
      text: "---\n# メモ\n\ntitle: a\nemoji: c\n# 終わり\n---\nx\n",
    });
  });

  it("どれか 1 つでも壊れていれば、全体を行ごとに合わせる", () => {
    const broken = BASE.replace("title: 題", "title: [題");
    expect(mergeArticle(BASE, broken, `${BASE}\n四\n`)).toEqual({
      ok: true,
      text: `${broken}\n四\n`,
    });
    // As fields these would merge; as lines they are next to each other and clash.
    expect(
      mergeArticle(BASE, broken, article({ title: "題", tags: "[技術]" })),
    ).toEqual({ ok: false });
  });

  it("合わせた結果が YAML として読めなくなるなら、ぶつかったとする", () => {
    const base = "---\na: &x 1\nb: 1\n---\nx\n";
    expect(
      mergeArticle(
        base,
        "---\na: &x 1\nb: *x\n---\nx\n",
        "---\na: 1\nb: 1\n---\nx\n",
      ),
    ).toEqual({ ok: false });
  });
});

describe("mergeArticle に無作為の変更を通す", () => {
  /** Numbers from 0 to 1 that depend only on the seed (mulberry32). */
  function random(seed: number): () => number {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const NAMES = ["title", "emoji", "topics", "date", "published"];

  type Side = { fields: Record<string, string>; paragraphs: string[] };

  it("足した行は消えず、片方だけの変更はその形になり、published と date は GitHub に従う", () => {
    const next = random(20261225);
    const chance = (p: number) => next() < p;
    const counts = { merged: 0, clashed: 0, bothDates: 0 };

    for (let round = 0; round < 1500; round++) {
      let id = 0;
      const base: Side = { fields: {}, paragraphs: [] };
      for (const name of NAMES) {
        if (chance(0.7)) base.fields[name] = `b${id++}`;
      }
      for (let i = Math.floor(next() * 7); i >= 0; i--) {
        base.paragraphs.push(`段落 b${id++}`);
      }
      const edit = (who: string) => {
        const side = structuredClone(base);
        const added: string[] = [];
        for (const name of NAMES) {
          if (chance(0.8)) continue;
          if (chance(0.2)) delete side.fields[name];
          else side.fields[name] = `${who}${id++}`;
        }
        for (let edits = Math.floor(next() * 3); edits > 0; edits--) {
          const at = Math.floor(next() * (side.paragraphs.length + 1));
          const line = `段落 ${who}${id++}`;
          if (chance(0.25)) {
            side.paragraphs.splice(at, 1);
          } else {
            added.push(line);
            side.paragraphs.splice(at, 0, line);
          }
        }
        const kept = added.filter((line) => side.paragraphs.includes(line));
        return { ...side, added: kept };
      };
      const mine = edit("m");
      const theirs = edit("t");
      const text = (side: Side) =>
        normalizeArticleText(article(side.fields, side.paragraphs));

      const result = mergeArticle(text(base), text(mine), text(theirs));
      if (text(mine) === text(base) || text(theirs) === text(base)) {
        const changed = text(mine) === text(base) ? theirs : mine;
        expect(result).toEqual({ ok: true, text: text(changed) });
        continue;
      }
      if (!result.ok) {
        counts.clashed++;
        continue;
      }
      counts.merged++;
      const merged = result.text ?? "";
      expect(readArticle(merged)).not.toBeNull();
      const lines = merged.split("\n");
      for (const line of [...mine.added, ...theirs.added]) {
        expect(lines).toContain(line);
      }
      for (const name of NAMES) {
        const [b, m, t] = [base, mine, theirs].map((side) => side.fields[name]);
        const expected = m === b ? t : t === b ? m : t;
        expect(getField(merged, name)).toBe(expected);
        if (m !== b && t !== b && m !== t) {
          expect(["date", "published"]).toContain(name);
          counts.bothDates++;
        }
      }
    }
    // The rounds have to reach every kind of result to mean anything.
    expect(counts.merged).toBeGreaterThan(200);
    expect(counts.clashed).toBeGreaterThan(200);
    expect(counts.bothDates).toBeGreaterThan(20);
    // It takes seconds, and more on a busy computer.
  }, 60_000);
});

describe("makeCopy", () => {
  it("題名に（控え）を付け、date と published を外す", () => {
    const text = article({
      ...FIELDS,
      date: "2026-01-01",
      published: "true",
      zenn: "true",
    });
    const copy = makeCopy(text);
    expect(copy).toBe(
      article({ ...FIELDS, title: "題（控え）", zenn: "true" }),
    );
    expect(makeCopy(copy)).toBe(copy);
  });

  it.each([
    ["2026", "2026（控え）"],
    ["2026-01-01 # 日付", "2026-01-01（控え）"],
    ['"a: b"', "a: b（控え）"],
    ["", "（控え）"],
  ])("題名が %s でも付けられる", (title, expected) => {
    expect(getField(makeCopy(article({ title })), "title")).toBe(expected);
  });

  it("壊れていれば、published の行だけを消す", () => {
    const text = article({ title: "[", date: "2026-01-01", published: "true" });
    const copy = makeCopy(text);
    expect(copy).toBe(article({ title: "[", date: "2026-01-01" }));
    expect(isPublished(copy)).toBe(false);
  });
});
