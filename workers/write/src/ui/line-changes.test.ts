import { expect, it } from "vitest";
import { lineChanges } from "./line-changes";

it("変わった行を、場所ごとに、消えた行と足した行に分ける", () => {
  expect(lineChanges("あ\nい\nう\nえ\n", "あ\nいい\nう\nえ\nお\n")).toEqual([
    { kind: "removed", text: "い" },
    { kind: "added", text: "いい" },
    { kind: "gap", text: "" },
    { kind: "added", text: "お" },
  ]);
});

it("空行だけの違いは出さない", () => {
  expect(lineChanges("あ\nい\n", "あ\n\nい\n")).toEqual([]);
});

it("同じ文章には、変わった行が無い", () => {
  expect(lineChanges("あ\n", "あ\n")).toEqual([]);
});
