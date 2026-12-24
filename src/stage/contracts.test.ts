/**
 * The names that the components of the top page, the CSS and the scripts of the stage agree on only
 * by writing them the same.
 */
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { stageBootScript } from "./boot";
import { COMMANDS } from "./lines";
import { ja } from "./lines-ja";
import { ORDER } from "./shots";

// The scripts of the stage look at these while they are read
vi.hoisted(() => {
  vi.stubGlobal("window", {});
  vi.stubGlobal("document", { documentElement: { lang: "ja" } });
});

const HOME = new URL("../components/home/", import.meta.url);
const components = Object.fromEntries(
  readdirSync(HOME)
    .filter((file) => file.endsWith(".astro"))
    .map((file) => [file, readFileSync(new URL(file, HOME), "utf8")]),
);
const source = Object.values(components).join("\n");

/** Returns the first group of every match of `pattern` in the components. */
const written = (pattern: RegExp) =>
  [...source.matchAll(pattern)].map((match) => match[1]);

describe("舞台とページの約束", () => {
  it("区画の id と、上のバーのリンクは、舞台の区画の並びと同じである", () => {
    expect(written(/<StageSection[^>]*?\bid="(\w+)"/g).toSorted()).toEqual(
      ORDER.toSorted(),
    );
    expect(
      [...components["TopBar.astro"].matchAll(/href="#(\w+)"/g)].map(
        (match) => match[1],
      ),
    ).toEqual(ORDER);
  });

  it("# で直接開ける区画は、最初の区画を除いた全部である", () => {
    const linked = /const linked = (\[[^\]]*\])/.exec(
      stageBootScript("v"),
    )?.[1];
    expect(JSON.parse(linked ?? "")).toEqual(ORDER.slice(1));
  });

  it("data-note の名前には、ミアのひとことがある", () => {
    const notes = written(/data-note="(\w+)"/g);
    expect(notes).not.toEqual([]);
    for (const note of notes) expect(ja.notes).toHaveProperty(note);
  });

  it("見出しのコマンドは、ロゴの横に打っても、その区画へ行く", () => {
    const commands = Object.values(components).flatMap((text) => {
      const id = /<StageSection[^>]*?\bid="(\w+)"/.exec(text)?.[1];
      const command = /<code aria-hidden="true">([^<]+)<\/code>/.exec(
        text,
      )?.[1];
      return id && command ? [[id, command] as const] : [];
    });
    expect(commands.length).toBeGreaterThan(3);
    for (const [id, command] of commands) {
      const hit = COMMANDS.find(({ match }) => match.test(command));
      expect(hit?.go, command).toBe(id);
    }
  });
});
