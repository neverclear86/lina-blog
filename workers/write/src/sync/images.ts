import {
  detectImageKind,
  type ImageKind,
} from "../../../../src/lib/article/image-kind";
import type { ImageIndex } from "./ports";
import { isSameArticle } from "./slug";

const EXTENSIONS: Record<ImageKind, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
  gif: "gif",
  avif: "avif",
};

/** The names that {@link nameImage} gives. */
const NAMED_BY_CONTENT = /^[0-9a-f]{12}\.(jpg|png|webp|gif|avif)$/;

/** The files of an article that go when it is deleted. Others were not put there by the editor. */
export const IMAGE_FILE = /\.(?:jpe?g|png|webp|gif|avif)$/i;

/**
 * Names an image after its content: 12 digits of its SHA-256 and the extension of its kind. Two
 * devices never give the same name to different images.
 *
 * @returns The name, or `null` when the bytes are not an image that an article can use.
 */
export async function nameImage(bytes: Uint8Array): Promise<string | null> {
  const kind = detectImageKind(bytes);
  if (kind === "other") return null;
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  const hex = Array.from(new Uint8Array(digest).subarray(0, 6), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `${hex}.${EXTENSIONS[kind]}`;
}

/** The kind that a name given by {@link nameImage} tells, or `null` for another name. */
export function kindOfName(name: string): ImageKind | null {
  const extension = NAMED_BY_CONTENT.exec(name)?.[1];
  const found = Object.entries(EXTENSIONS).find(([, it]) => it === extension);
  return found === undefined ? null : (found[0] as ImageKind);
}

/** Where an image is: on the device, on GitHub, or both. */
export type FoundImage = {
  /** Its key on the device, if it was added here. */
  key: string | null;
  /** The SHA of its blob, if it has been uploaded. */
  sha: string | null;
};

/**
 * Finds the image that an article means by a name.
 *
 * An image named after its content is the same one next to every article, so a paragraph that was
 * moved to another article finds it. Any other name, such as `photo.png`, can be another image there,
 * and is only looked for next to the article itself and the articles that it is a copy of. That
 * includes the slug that an article had before it was published: the files under the new one are only
 * known after the next sync.
 *
 * @param slugs The article and what it is a copy of, the nearest first.
 */
export function findImage(
  { files, images }: ImageIndex,
  slugs: readonly string[],
  name: string,
): FoundImage | null {
  const added = images.get(name);
  if (added !== undefined) return { key: added.key, sha: added.sha };
  for (const slug of slugs) {
    const sha =
      files.get(slug)?.get(name) ??
      [...files]
        .find(([it, names]) => isSameArticle(it, slug) && names.has(name))?.[1]
        .get(name);
    if (sha !== undefined) return { key: null, sha };
  }
  if (kindOfName(name) === null) return null;
  for (const names of files.values()) {
    const sha = names.get(name);
    if (sha !== undefined) return { key: null, sha };
  }
  return null;
}
