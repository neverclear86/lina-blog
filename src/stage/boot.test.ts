import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type StageChoice, stageBootScript } from "./boot";

/** What the script finds in the browser. */
interface Browser {
  hash?: string;
  screen?: { width: number; height: number };
  devicePixelRatio?: number;
  navigator?: Record<string, unknown>;
  stored?: string | null;
  reducedMotion?: boolean;
}

/** Runs the boot script in a stand-in for the browser and returns what it left behind. */
function boot({
  hash = "",
  screen = { width: 1920, height: 1080 },
  devicePixelRatio = 1,
  navigator = { hardwareConcurrency: 12 },
  stored = null,
  reducedMotion = false,
}: Browser = {}) {
  const classes = new Set<string>();
  const fetched: string[] = [];
  const timers: (number | undefined)[] = [];
  let beforePaint = 0;
  const window: { linaStage?: StageChoice } = {};
  const document = {
    documentElement: {
      classList: {
        add: (...names: string[]) => {
          for (const name of names) classes.add(name);
        },
        remove: (name: string) => classes.delete(name),
        contains: (name: string) => classes.has(name),
      },
    },
    createElement: () => ({ href: "" }),
    head: { append: (link: { href: string }) => fetched.push(link.href) },
  };
  new Function(
    ...["document", "location", "screen", "devicePixelRatio", "navigator"],
    ...["localStorage", "matchMedia", "setTimeout", "window"],
    "requestAnimationFrame",
    stageBootScript("1a2b3c4d"),
  )(
    document,
    { hash },
    screen,
    devicePixelRatio,
    navigator,
    { getItem: () => stored },
    () => ({ matches: reducedMotion }),
    (run: () => void, ms?: number) => {
      timers.push(ms);
      if (ms === undefined) run();
    },
    window,
    (run: () => void) => {
      beforePaint = fetched.length;
      run();
    },
  );
  return { classes, fetched, timers, beforePaint, choice: window.linaStage };
}

describe("stageBootScript", () => {
  it("開幕の印を付け、来なかったときの備えを 1.5 秒と 8 秒に置く", () => {
    const { classes, timers } = boot();
    expect([...classes]).toEqual(["js", "opening", "mute"]);
    expect(timers).toEqual([1500, 8000]);
  });

  it("ふつうの PC では、中くらいの映像から始めて、開幕に要るものを先に取る", () => {
    const { choice, fetched } = boot();
    expect(choice).toEqual({
      set: "",
      films: ["@2", "@2"],
      version: "1a2b3c4d",
    });
    expect(fetched).toEqual([
      "/stage/rigs/hero.bin?1a2b3c4d",
      "/stage/type.bin?1a2b3c4d",
      "/stage/films/intro_hero@2.bin?1a2b3c4d",
    ]);
  });

  it("細かい画面の PC では、いちばん細かい映像と絵を使う", () => {
    const { choice } = boot({
      screen: { width: 2560, height: 1440 },
      devicePixelRatio: 1,
    });
    expect(choice).toMatchObject({ set: "@2", films: ["@3", "@3"] });
  });

  it("スマホは小さい映像から始め、前に速いと分かっていれば上の組から始める", () => {
    const phone = {
      screen: { width: 390, height: 844 },
      devicePixelRatio: 3,
      navigator: { hardwareConcurrency: 6 },
    };
    expect(boot(phone).choice).toMatchObject({ set: "", films: ["", "@2"] });
    expect(boot({ ...phone, stored: "1" }).choice).toMatchObject({
      set: "",
      films: ["@2", "@2"],
    });
  });

  it("スマホでは、最初の描画のあとで取り始める", () => {
    const { fetched, beforePaint } = boot({
      screen: { width: 390, height: 844 },
    });
    expect(beforePaint).toBe(0);
    expect(fetched).toHaveLength(3);
  });

  it("細い回線、通信の節約、メモリの少ない端末では、小さい映像だけを使う", () => {
    for (const navigator of [
      { connection: { effectiveType: "3g" } },
      { connection: { saveData: true } },
      { deviceMemory: 2 },
    ]) {
      expect(boot({ navigator }).choice?.films).toEqual(["", ""]);
    }
  });

  it("# で開いた区画の絵を先に取り、開幕の映像は取らない。知らない # は最初の区画として扱う", () => {
    expect(boot({ hash: "#mia" }).fetched).toEqual([
      "/stage/rigs/mia.bin?1a2b3c4d",
      "/stage/type.bin?1a2b3c4d",
    ]);
    expect(boot({ hash: "#nothing" }).fetched).toEqual(boot().fetched);
  });

  it("動きを減らす設定では、開幕の映像を取らない", () => {
    expect(boot({ reducedMotion: true }).fetched).not.toContain(
      "/stage/films/intro_hero@2.bin?1a2b3c4d",
    );
  });
});

describe("public/stage/", () => {
  const FILES = new URL("../../public/stage/", import.meta.url);
  const SECTIONS = ["hero", "about", "blog", "watch", "mia", "contact"];

  it("区画ごとの絵と、隣の区画への映像と、一周の映像が、すべての細かさでそろっている", () => {
    const wanted = [
      ...[...SECTIONS, "desk"].flatMap((name) => [
        `rigs/${name}.bin`,
        `rigs/${name}.alt.bin`,
      ]),
      ...["", "@2", "@3"].flatMap((size) => [
        `films/intro_hero${size}.bin`,
        ...SECTIONS.slice(1).flatMap((name, i) => [
          `films/${SECTIONS[i]}_${name}${size}.bin`,
          `films/${name}_${SECTIONS[i]}${size}.bin`,
        ]),
      ]),
      ...["", "@2"].flatMap((size) =>
        SECTIONS.map((name) => `films/turn_${name}${size}.bin`),
      ),
    ];
    expect(
      wanted.filter((file) => !existsSync(new URL(encodeURI(file), FILES))),
    ).toEqual([]);
  });

  it("モデルの形のファイルを置かない", () => {
    const files = readdirSync(FILES, { recursive: true, encoding: "utf8" });
    expect(
      files.filter((file) =>
        /\.(?:glb|gltf|vrm|fbx|unitypackage|blend|obj|prefab|mesh)$/i.test(
          file,
        ),
      ),
    ).toEqual([]);
    for (const file of files.filter((name) => name.endsWith(".bin"))) {
      const head = readFileSync(
        new URL(encodeURI(file.replaceAll("\\", "/")), FILES),
      ).subarray(0, 4);
      expect(head.toString("latin1")).not.toBe("glTF");
    }
  });
});
