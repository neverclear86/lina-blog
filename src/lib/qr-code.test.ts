import { encode } from "uqr";
import { describe, expect, it } from "vitest";
import { qrCode } from "./qr-code";

const TEXT = "LIGHTNING:LNURL1SAMPLE";

/** Returns the modules that `path` fills, as rows of `size` booleans. */
function drawn({ size, path }: { size: number; path: string }): boolean[][] {
  const rows = Array.from({ length: size }, () =>
    new Array<boolean>(size).fill(false),
  );
  const runs = [...path.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)];
  expect(runs.map(([run]) => run).join("")).toBe(path);
  for (const [, x, y, width, back] of runs) {
    expect(back).toBe(width);
    rows[Number(y)]?.fill(true, Number(x), Number(x) + Number(width));
  }
  return rows;
}

describe("qrCode", () => {
  it("誤り訂正 M の QR コードの黒い点を、全部 1 本のパスで塗る", () => {
    const { data } = encode(TEXT, { ecc: "M", border: 4 });
    expect(drawn(qrCode(TEXT))).toEqual(data);
  });

  it("周りに 4 マスの余白がある", () => {
    const code = qrCode(TEXT);
    const dark = drawn(code).flatMap((row, y) =>
      row.flatMap((on, x) => (on ? [x, y] : [])),
    );
    expect(Math.min(...dark)).toBe(4);
    expect(Math.max(...dark)).toBe(code.size - 5);
  });
});
