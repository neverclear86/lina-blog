import sharp from "sharp";

/**
 * A rectangle in pixels. `left` and `top` are the offsets of its top left corner from the top
 * left corner of the image.
 */
export type Box = { left: number; top: number; width: number; height: number };

/**
 * How an avatar is made from the original. `name` is the file stem of the original
 * (`<name>.png`) and of the output (`src/assets/<name>.webp`). `width` and `height` are the size
 * of the output. `fit: "contain"` shrinks the crop until it fits in `width` × `height`, keeps
 * its ratio and centres it on transparent pixels. `fit: "fill"` shrinks the crop to `width` ×
 * `height`, which differs from the crop's ratio by at most 0.2%.
 */
export type AvatarSpec = {
  name: string;
  width: number;
  height: number;
  fit: "contain" | "fill";
};

/**
 * The avatars of v2.1 that the site uses: `lgtm-fullbody` in the sample article, `main-visual` for
 * the text art, `lgtm-bastup` at the end of an article and `hate` in its message boxes. The first
 * two show the whole figure and are centred in frames of the same ratio, 851:1500.
 */
export const AVATARS: readonly AvatarSpec[] = [
  { name: "lgtm-fullbody", width: 1356, height: 2390, fit: "contain" },
  { name: "main-visual", width: 1356, height: 2390, fit: "contain" },
  { name: "lgtm-bastup", width: 748, height: 600, fit: "fill" },
  { name: "hate", width: 145, height: 192, fit: "fill" },
];

/**
 * The smallest rectangle that holds every pixel whose alpha is above 0, or `null` when the
 * image is fully transparent. `alpha` is the alpha channel, one byte per pixel in row order.
 */
export function alphaBounds(
  alpha: Uint8Array,
  width: number,
  height: number,
): Box | null {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alpha[y * width + x] === 0) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  if (right < 0) return null;
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 };

/**
 * Makes one avatar from the original PNG at `source`: crops it to the bounds of its non-transparent
 * pixels (`alphaBounds`), shrinks it as `spec` says and returns the lossless WebP. Throws when
 * the original is fully transparent.
 */
export async function buildAvatar(
  source: string,
  spec: AvatarSpec,
): Promise<Buffer> {
  const { data, info } = await sharp(source)
    .ensureAlpha()
    .extractChannel(3)
    .raw()
    .toBuffer({ resolveWithObject: true });
  const box = alphaBounds(data, info.width, info.height);
  if (box === null) throw new Error(`${source} is fully transparent`);
  return sharp(source)
    .extract(box)
    .resize({
      width: spec.width,
      height: spec.height,
      fit: spec.fit,
      background: TRANSPARENT,
    })
    .webp({ lossless: true, effort: 6 })
    .toBuffer();
}
