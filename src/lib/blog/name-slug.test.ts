import { describe, expect, it } from "vitest";
import { nameSlug } from "./name-slug";

describe("nameSlug", () => {
  it.each([
    ["Minecraft", "minecraft"],
    ["Ｍｉｎｅｃｒａｆｔ", "minecraft"],
    ["MODパック攻略", "modパック攻略"],
    ["サーバー", "サーバー"],
    ["Next.js", "next-js"],
    ["Factorio: Space Age", "factorio-space-age"],
    ["snake_case", "snake_case"],
    ["a/b", "a-b"],
    ["（仮）攻略！", "仮-攻略"],
  ])("%s を %s にする", (name, slug) => {
    expect(nameSlug(name)).toBe(slug);
  });

  it("C と C++ と C# を分ける", () => {
    expect(["C", "C++", "C#"].map(nameSlug)).toEqual([
      "c",
      "cplusplus",
      "csharp",
    ]);
  });

  it("濁点の書き方が違う同じ字を、同じにする", () => {
    expect(nameSlug("ガ".normalize("NFD"))).toBe(nameSlug("ガ"));
  });

  it("記号だけの名前も、空や . にしない", () => {
    expect(["🐈", "..", "!?"].map(nameSlug)).toEqual([
      "1f408",
      "2e-2e",
      "21-3f",
    ]);
  });
});
