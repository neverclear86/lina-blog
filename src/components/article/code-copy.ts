/**
 * The logic of the copy buttons that does not touch the DOM: those of a post (`./copy-button`) and the
 * one of the top page (`ContactSection.astro`).
 */

/** Result of a click on the copy button. */
export type CopyResult = "copied" | "failed";

/**
 * Whether a copy button works for `code`, the code of a code block or the address that the
 * button copies: the browser has a function that writes to the clipboard (`writeText` of
 * `navigator.clipboard`, which is missing outside a secure context), and `code` has something
 * other than whitespace.
 */
export function canCopy(writeText: unknown, code: string): boolean {
  return typeof writeText === "function" && code.trim() !== "";
}

/**
 * Writes `text` with `writeText` and returns `"copied"`. Returns `"failed"` when `writeText`
 * rejects or throws (the user denied the permission, or the document is not focused). It never
 * throws.
 */
export async function copyText(
  writeText: (text: string) => Promise<void>,
  text: string,
): Promise<CopyResult> {
  try {
    await writeText(text);
    return "copied";
  } catch {
    return "failed";
  }
}
