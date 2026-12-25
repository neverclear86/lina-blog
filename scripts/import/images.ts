import sharp from "sharp";

/** Longest side of an image on the site, in pixels. The writing page shrinks photos to the same. */
export const MAX_IMAGE_SIDE = 1600;

/**
 * Turns an image of an article into the file the site serves: WebP, at most
 * {@link MAX_IMAGE_SIDE} pixels on each side, without EXIF, XMP and IPTC, which may hold where a
 * photo was taken. A photo is turned upright by its EXIF orientation first, and an animated GIF or
 * WebP keeps its frames. An image that already has this form is returned as it is, so that a photo
 * the writing page has shrunk is not compressed twice.
 *
 * @param source The bytes of a JPEG, PNG, WebP, GIF or AVIF file.
 * @returns The bytes of the WebP file.
 * @throws {Error} When `source` cannot be read as an image.
 */
export async function toSiteImage(source: Uint8Array): Promise<Uint8Array> {
  const { format, width, height, pageHeight, exif, xmp, iptc } = await sharp(
    source,
    { animated: true },
  ).metadata();
  const fits = Math.max(width, pageHeight ?? height) <= MAX_IMAGE_SIDE;
  if (format === "webp" && fits && !exif && !xmp && !iptc) {
    // Reads every pixel, so that a file that breaks off fails here too.
    await sharp(source, { animated: true }).stats();
    return source;
  }
  return sharp(source, { animated: true, autoOrient: true })
    .resize({
      width: MAX_IMAGE_SIDE,
      height: MAX_IMAGE_SIDE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp()
    .toBuffer();
}
