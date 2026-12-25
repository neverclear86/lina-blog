import { describe, expect, it } from "vitest";
import { detectImageKind } from "./image-kind";

/** The bytes of a string whose characters are all below U+0100. */
function bytes(text: string): Uint8Array {
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

describe("detectImageKind", () => {
  it.each([
    ["jpeg", "\xff\xd8\xff\xe0"],
    ["png", "\x89PNG\r\n\x1a\n"],
    ["gif", "GIF89a"],
    ["webp", "RIFF\x00\x00\x00\x00WEBPVP8 "],
    ["avif", "\x00\x00\x00\x14ftypavif\x00\x00\x00\x00mif1"],
    ["avif", "\x00\x00\x00\x18ftypmif1\x00\x00\x00\x00miafavif"],
    ["other", "\x00\x00\x00\x14ftypheic\x00\x00\x00\x00mif1avif"],
    ["other", "RIFF\x00\x00\x00\x00WAVE"],
    ["other", "<svg xmlns="],
    ["other", ""],
  ])("先頭のバイト列から %s と分かる", (kind, text) => {
    expect(detectImageKind(bytes(text))).toBe(kind);
  });

  it("大きいバイト列の途中を指していても読める", () => {
    const buffer = bytes(`xx\x00\x00\x00\x14ftypavif${"\x00".repeat(100_000)}`);
    expect(detectImageKind(buffer.subarray(2))).toBe("avif");
  });
});
