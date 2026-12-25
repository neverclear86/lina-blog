import { describe, expect, it } from "vitest";
import { canCopy, copyText } from "./code-copy";

describe("canCopy", () => {
  it("書き込みの関数があり、コードに文字があるときは true を返す", () => {
    expect(canCopy(() => Promise.resolve(), "bun run build\n")).toBe(true);
  });

  it("書き込みの関数が無いとき（安全でない文脈の navigator.clipboard）は false を返す", () => {
    expect(canCopy(undefined, "bun run build")).toBe(false);
  });

  it("書き込みが関数でないときは false を返す", () => {
    expect(canCopy("writeText", "bun run build")).toBe(false);
    expect(canCopy({}, "bun run build")).toBe(false);
  });

  it.each(["", "\n", " \n\t"])(
    "コードが空か空白だけ（%j）のときは false を返す",
    (code) => {
      expect(canCopy(() => Promise.resolve(), code)).toBe(false);
    },
  );
});

describe("copyText", () => {
  it("書き込みが成功すると、渡した文字列を書いて copied を返す", async () => {
    const written: string[] = [];
    const result = await copyText((text) => {
      written.push(text);
      return Promise.resolve();
    }, "line 1\nline 2\n");
    expect(result).toBe("copied");
    expect(written).toEqual(["line 1\nline 2\n"]);
  });

  it("書き込みが拒否されると failed を返し、例外を投げない", async () => {
    const result = await copyText(
      () => Promise.reject(new DOMException("denied", "NotAllowedError")),
      "x",
    );
    expect(result).toBe("failed");
  });

  it("書き込みが同期に例外を投げても failed を返す", async () => {
    const result = await copyText(() => {
      throw new TypeError("not a function");
    }, "x");
    expect(result).toBe("failed");
  });
});
