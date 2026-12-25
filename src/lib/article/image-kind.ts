/** The kinds of image that an article can use. */
export type ImageKind = "jpeg" | "png" | "webp" | "gif" | "avif";

/** The most bytes that {@link detectImageKind} looks at. */
export const IMAGE_HEAD_LENGTH = 256;

/**
 * Tells the kind of an image from its first bytes, whatever its file name says.
 *
 * @param bytes The file, or at least its first {@link IMAGE_HEAD_LENGTH} bytes.
 * @returns The kind, or `"other"` for anything else.
 */
export function detectImageKind(bytes: Uint8Array): ImageKind | "other" {
  const text = String.fromCharCode(...bytes.subarray(0, IMAGE_HEAD_LENGTH));
  if (text.startsWith("\xff\xd8\xff")) return "jpeg";
  if (text.startsWith("\x89PNG\r\n\x1a\n")) return "png";
  if (/^GIF8[79]a/.test(text)) return "gif";
  if (/^RIFF[\s\S]{4}WEBP/.test(text)) return "webp";
  if (text.slice(4, 8) === "ftyp" && bytes.length >= 12) {
    // The size of the box, its major brand, a version, then the compatible brands.
    const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
    const brands = [text.slice(8, 12)];
    for (let at = 16; at + 4 <= Math.min(size, text.length); at += 4) {
      brands.push(text.slice(at, at + 4));
    }
    if (brands.includes("avif") || brands.includes("avis")) return "avif";
  }
  return "other";
}
