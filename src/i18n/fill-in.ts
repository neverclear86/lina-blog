/**
 * Puts `value` in the place of `{name}` or `{count}` in a UI string of `./ui`. It is in a file of its
 * own so that the script of a page can use it without all the UI strings.
 */
export function fillIn(text: string, value: string | number): string {
  return text.replace(/\{(?:name|count)\}/, () => String(value));
}
