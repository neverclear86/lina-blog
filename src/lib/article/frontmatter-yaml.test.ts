import { parseYaml } from "@astrojs/internal-helpers/yaml";
import { describe, expect, it } from "vitest";
import { parseFrontmatterYaml } from "./frontmatter-yaml";

/** What `read` makes of `source`: its value, or that it throws. */
function outcome(read: (source: string) => unknown, source: string) {
  try {
    return { value: read(source) };
  } catch {
    return { throws: true };
  }
}

describe("parseFrontmatterYaml", () => {
  it.each([
    "title: 記事\ntopics: [astro, yaml]\nsponsor:\n  name: a\n",
    "title: 2026\n",
    "date: 2000-01-01T00:00:00Z\n",
    "title: 2026-01-01\n",
    "title: 0b11\n",
    "title: !foo x\n",
    "a: &x {b: 1}\nc:\n  <<: *x\n",
    'title: "a\nb"\n',
    "a: 1\na: 2\n",
    "title: [\n",
    "a: *missing\n",
    "title: x\n...\ndate: 2000-01-01\n",
    "~\n",
    "",
  ])(
    "Astro が記事の frontmatter を読むときと同じ結果になる（%j）",
    (source) => {
      expect(outcome(parseFrontmatterYaml, source)).toEqual(
        outcome(parseYaml, source),
      );
    },
  );

  it("date-time は Date になる", () => {
    expect(parseFrontmatterYaml("date: 2026-09-28T12:34:56Z\n")).toEqual({
      date: new Date("2026-09-28T12:34:56Z"),
    });
  });
});
