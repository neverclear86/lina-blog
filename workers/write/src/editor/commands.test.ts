import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import {
  EditorSelection,
  EditorState,
  type TransactionSpec,
} from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { describe, expect, it } from "vitest";
import { commands } from "./commands";

/**
 * Runs a command on a text in which `⟦` and `⟧` are the ends of the selection, or `|` the cursor,
 * and gives the text back with the same signs.
 */
function run(
  marked: string,
  command: (view: EditorView) => void,
  readOnly = false,
): string {
  const doc = marked.replace(/[⟦⟧|]/g, "");
  const from = marked.search(/[⟦|]/);
  const to = marked.includes("⟧") ? marked.indexOf("⟧") - 1 : from;
  let state = EditorState.create({
    doc,
    selection: EditorSelection.range(from, to),
    extensions: [
      EditorState.readOnly.of(readOnly),
      markdown({ base: markdownLanguage }),
    ],
  });
  const view = {
    get state() {
      return state;
    },
    dispatch(spec: TransactionSpec) {
      state = state.update(spec).state;
    },
    focus() {},
  };
  command(view as unknown as EditorView);
  const { main } = state.selection;
  const text = state.doc.toString();
  if (main.empty) return `${text.slice(0, main.from)}|${text.slice(main.from)}`;
  return `${text.slice(0, main.from)}⟦${text.slice(main.from, main.to)}⟧${text.slice(main.to)}`;
}

describe("bold", () => {
  it.each([
    ["選んだ文字に付ける", "⟦猫⟧が好き", "**⟦猫⟧**が好き"],
    ["もう一度で外す", "**⟦猫⟧**が好き", "⟦猫⟧が好き"],
    ["印ごと選んでも外す", "⟦**猫**⟧が好き", "⟦猫⟧が好き"],
    ["太字の一部を選んでも外す", "**黒い⟦猫⟧**が好き", "黒い⟦猫⟧が好き"],
    [
      "一部が太字なら、全体を太字にする",
      "⟦黒い**猫**が好き⟧",
      "**⟦黒い猫が好き⟧**",
    ],
    [
      "太字の途中から選ぶと、つなげる",
      "**黒い⟦猫**が⟧好き",
      "**⟦黒い猫が⟧**好き",
    ],
    ["文字に続く括弧は、外に出す", "⟦「猫」⟧が好き", "「**⟦猫⟧**」が好き"],
    ["文字に続く句点は、外に出す", "⟦猫。⟧犬", "**⟦猫⟧**。犬"],
    ["括弧の片方だけを外に出さない", "⟦猫（ねこ）⟧は", "**⟦猫（ねこ）⟧**は"],
    ["読まれない印も、もう一度で外す", "**⟦猫（ねこ）⟧**は", "⟦猫（ねこ）⟧は"],
    ["括弧だけの行は、括弧ごと付ける", "⟦「猫」⟧", "**⟦「猫」⟧**"],
    ["前後の空白は、外に出す", "a⟦ 猫 ⟧b", "a **⟦猫⟧** b"],
    ["リストの印は、外に出す", "⟦- 一⟧", "- **⟦一⟧**"],
    ["見出しの印は、外に出す", "⟦## 一⟧", "## **⟦一⟧**"],
    [
      "何行も選ぶと、空の行を除いて、行ごとに付ける",
      "⟦一\n\n　\n- 二⟧",
      "**⟦一**\n\n　\n- **二⟧**",
    ],
    ["何行も選んで、もう一度で外す", "**⟦一**\n\n**二⟧**", "⟦一\n\n二⟧"],
    [
      "写真とコードには付けない",
      "⟦一\n\n![](a.webp)\n\n```\nx\n```⟧",
      "**⟦一⟧**\n\n![](a.webp)\n\n```\nx\n```",
    ],
    ["選んでいなければ、間に書く", "a |", "a **|**"],
    ["太字の終わりからは、外に出る", "**猫|**", "**猫**|"],
  ])("%s", (_name, before, after) => {
    expect(run(before, commands.bold)).toBe(after);
  });
});

describe("list と heading", () => {
  it.each([
    ["リストにする", "猫|", commands.list, "- 猫|"],
    ["リストをやめる", "- 猫|", commands.list, "猫|"],
    ["選んだ行をリストにする", "⟦一\n\n二⟧", commands.list, "- ⟦一\n\n- 二⟧"],
    ["混ざった行はリストに揃える", "⟦- 一\n二⟧", commands.list, "⟦- 一\n- 二⟧"],
    ["字下げしたリストをやめる", "- 一\n  - 二|", commands.list, "- 一\n二|"],
    ["番号のリストを替える", "1. 猫|", commands.list, "- 猫|"],
    ["見出しをリストに替える", "## 猫|", commands.list, "- 猫|"],
    ["リストを見出しに替える", "- 猫|", commands.heading, "## 猫|"],
    ["見出しにする", "猫|", commands.heading, "## 猫|"],
    ["小さい見出しにする", "## 猫|", commands.heading, "### 猫|"],
    ["見出しをやめる", "### 猫|", commands.heading, "猫|"],
  ])("%s", (_name, before, command, after) => {
    expect(run(before, command)).toBe(after);
  });
});

describe("link と pasteLink", () => {
  it.each([
    ["文字を選ぶと、行き先を書く所へ", "⟦猫⟧の", "[猫](|)の"],
    [
      "URL を選ぶと、文字を書く所へ",
      "⟦https://a.example/⟧",
      "[|](https://a.example/)",
    ],
    ["選んでいなければ、文字を書く所へ", "a|", "a[|]()"],
  ])("%s", (_name, before, after) => {
    expect(run(before, commands.link)).toBe(after);
  });

  it.each([
    ["⟦猫⟧の", "https://a.example/\n", "[猫](https://a.example/)|の"],
    ["⟦猫⟧の", "犬", null],
    ["猫|の", "https://a.example/", null],
    ["⟦https://b.example/⟧", "https://a.example/", null],
    ["⟦一\n二⟧", "https://a.example/", null],
    ["[|]()の", "https://a.example/", "[|](https://a.example/)の"],
    ["[語](|)の", "https://a.example/", null],
    [
      "[⟦語⟧](https://b.example/)の",
      "https://a.example/",
      "[⟦語⟧](https://a.example/)の",
    ],
    ["[語](https://⟦b.example⟧/)の", "https://a.example/", null],
    ["`⟦語⟧`の", "https://a.example/", null],
    ["```\n⟦語⟧\n```", "https://a.example/", null],
  ])("%j に %j を貼る", (before, pasted, after) => {
    let taken = false;
    const text = run(before, (view) => {
      taken = commands.pasteLink(view, pasted);
    });

    expect(taken).toBe(after !== null);
    expect(text).toBe(after ?? before);
  });
});

describe("note と details", () => {
  const box = (text: string) =>
    `<aside class="note">\n\n${text}|\n\n</aside>\n\n`;

  it.each([
    ["空の行に入れる", "|", box("")],
    ["書いている行の下に入れる", "一|", `一\n\n${box("")}`],
    ["選んだ文字を中に移す", "一⟦二⟧三", `一\n\n${box("二")}三`],
    ["太字は、印ごと移す", "**⟦LED⟧**", box("**LED**")],
    [
      "太字の一部を選んでも、印を分けない",
      "一**黒い⟦猫⟧**",
      `一\n\n${box("**黒い猫**")}`,
    ],
    ["太字にまたがっても、印を分けない", "⟦一**二⟧三**", box("一**二三**")],
    [
      "読まれない印も、印ごと移す",
      "**⟦猫（ねこ）⟧**は",
      `${box("**猫（ねこ）**")}は`,
    ],
    [
      "リンクを分けない",
      "[⟦猫⟧](https://a.example/)",
      box("[猫](https://a.example/)"),
    ],
    ["コードを分けない", "`⟦猫⟧`", box("`猫`")],
    ["リストの印ごと移す", "- 一\n- ⟦二⟧", `- 一\n\n${box("- 二")}`],
  ])("%s", (_name, before, after) => {
    expect(run(before, commands.note)).toBe(after);
  });

  it("折りたたみも、太字を印ごと移す", () => {
    expect(run("**⟦LED⟧**", commands.details)).toBe(
      "<details>\n<summary>見出し</summary>\n\n**LED**|\n\n</details>\n\n",
    );
  });
});

describe("photos", () => {
  const add = (position: number) => (view: EditorView) =>
    commands.photos(view, ["a.webp", "b.webp"], position, true);

  it.each([
    ["空の本文", "|", 0, "![](a.webp)\n\n![](b.webp)\n\n|"],
    ["段落の間", "一|\n\n二", 1, "一\n\n![](a.webp)\n\n![](b.webp)\n\n|\n\n二"],
    [
      "ほかの所を書いている",
      "一\n\n二|",
      1,
      "一\n\n![](a.webp)\n\n![](b.webp)\n\n二|",
    ],
  ])("%s", (_name, before, position, after) => {
    expect(run(before, add(position))).toBe(after);
  });

  it("本文にいなければ、カーソルを動かさず、空行も増やさない", () => {
    const text = run("一|\n\n二", (view) =>
      commands.photos(view, ["a.webp"], 1, false),
    );

    expect(text).toBe("一|\n\n![](a.webp)\n\n二");
  });
});

it("直せない間は、どのボタンも文章を変えない", () => {
  const { bold, code, details, heading, link, list, note } = commands;
  for (const command of [bold, code, details, heading, link, list, note]) {
    expect(run("⟦猫⟧の", command, true)).toBe("⟦猫⟧の");
  }
});
