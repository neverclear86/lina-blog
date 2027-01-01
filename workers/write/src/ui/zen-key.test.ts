import { expect, it } from "vitest";
import { isZenKey } from "./zen-key";

const press = (keys: Partial<Parameters<typeof isZenKey>[0]>) =>
  isZenKey({
    key: "\\",
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    isComposing: false,
    repeat: false,
    ...keys,
  });

it("Ctrl か Cmd と一緒なら、禅モードを切り替える", () => {
  expect(press({ ctrlKey: true })).toBe(true);
  expect(press({ metaKey: true })).toBe(true);
});

it("修飾キーが無ければ、文字を打つだけにする", () => {
  expect(press({})).toBe(false);
});

it("Shift や Alt と一緒なら、切り替えない", () => {
  expect(press({ ctrlKey: true, shiftKey: true })).toBe(false);
  expect(press({ ctrlKey: true, altKey: true })).toBe(false);
});

it("変換中と、押したままの繰り返しでは、切り替えない", () => {
  expect(press({ ctrlKey: true, isComposing: true })).toBe(false);
  expect(press({ ctrlKey: true, repeat: true })).toBe(false);
});

it("Escape では、切り替えない", () => {
  expect(press({ key: "Escape" })).toBe(false);
  expect(press({ key: "Escape", ctrlKey: true })).toBe(false);
});
