import { describe, expect, it } from "vitest";
import { ANSI_ART_COLUMNS, renderAnsiArt } from "./ansi-art";
import { ANSI_ART_SOURCE, decodeAnsiArtSource } from "./ansi-art-source";

function strip(text: string): string {
  return text
    .split("\x1b")
    .map((part, i) => (i === 0 ? part : part.replace(/^\[[0-9;]*m/, "")))
    .join("");
}

/** Splits the output at its single trailing newline, keeping empty lines. */
function lines(output: string): string[] {
  return output.slice(0, -1).split("\n");
}

describe("decodeAnsiArtSource", () => {
  it("元の画像は src/assets/main-visual.webp である", () => {
    expect(
      ANSI_ART_SOURCE.pathname.endsWith("/src/assets/main-visual.webp"),
    ).toBe(true);
  });

  it("上半身を、34 桁 24 行になる大きさに縮める", async () => {
    const image = await decodeAnsiArtSource();
    expect(image.width).toBe(ANSI_ART_COLUMNS);
    const rows = lines(renderAnsiArt(image));
    expect(rows).toHaveLength(24);
    for (const row of rows) {
      expect([...strip(row)]).toHaveLength(34);
      expect(row.endsWith("\x1b[0m")).toBe(true);
    }
  });
});
