/** Which files of the brand kit the face mark uses, for a size and a face. */

/** The face the mark is drawn on: "default" for `--bg`, "inverse" for `--text`. */
export type FaceTone = "default" | "inverse";

/** A mark file of the kit (`icon-<color>.svg`), in the regular or the small version. */
export type MarkFile = `${"icon" | "icon-small"}-${"dark" | "ivory"}`;

/**
 * Smallest side, in CSS pixels, of the square a mark is drawn in with the regular version. The
 * mark is 14.5/16 of the square tall and the icon guidelines set 40px for its height, so the
 * square needs 40 / (14.5 / 16) = 44.1px.
 */
const MARK_REGULAR_MIN = 45;

/**
 * Smallest side of the square a mark is drawn in at all. The guidelines set 24px for the height
 * of the small version, so the square needs 24 / (14.5 / 16) = 26.5px.
 */
const MARK_SMALL_MIN = 27;

/**
 * Returns the files of the mark for a square of `size` CSS pixels, one for each theme: the
 * regular version from 45px, the small one from 27px up to 44px. With the "default" tone the
 * light theme gets the dark mark and the dark theme the ivory one; "inverse" swaps them. Throws
 * a RangeError below 27px, where the guidelines use no face.
 */
export function markFiles(
  size: number,
  tone: FaceTone = "default",
): { light: MarkFile; dark: MarkFile } {
  if (!(size >= MARK_SMALL_MIN)) {
    throw new RangeError(
      `The mark needs a square of at least ${MARK_SMALL_MIN}px, got ${size}px`,
    );
  }
  const version = size >= MARK_REGULAR_MIN ? "icon" : "icon-small";
  return tone === "inverse"
    ? { light: `${version}-ivory`, dark: `${version}-dark` }
    : { light: `${version}-dark`, dark: `${version}-ivory` };
}
