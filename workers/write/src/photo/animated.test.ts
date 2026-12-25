import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { isAnimated } from "./animated";

/** Draws frames of one color each, below one another as sharp takes them. */
function frames(count: number) {
  const width = 8;
  const height = 8;
  const pixels = Buffer.alloc(width * height * count * 3);
  for (let frame = 0; frame < count; frame++) {
    pixels.fill(60 * (frame + 1), frame * width * height * 3);
  }
  return sharp(pixels, {
    raw: { width, height: height * count, channels: 3, pageHeight: height },
  });
}

describe("isAnimated", () => {
  it.each([
    ["動く GIF", () => frames(3).gif({ delay: [80, 80, 80] }), true],
    ["1 枚の GIF", () => frames(1).gif(), false],
    ["動く WebP", () => frames(3).webp({ delay: [80, 80, 80] }), true],
    ["1 枚の WebP", () => frames(1).webp(), false],
    ["PNG", () => frames(1).png(), false],
    ["JPEG", () => frames(1).jpeg(), false],
  ])("%s", async (_, make, animated) => {
    expect(isAnimated(await make().toBuffer())).toBe(animated);
  });

  it("途中で切れた GIF でも止まらない", async () => {
    const bytes = await frames(3).gif().toBuffer();
    for (let length = 0; length < bytes.length; length++) {
      isAnimated(bytes.subarray(0, length));
    }
  });
});
