/**
 * Whether a key press turns the zen mode on or off: Ctrl+\ or Cmd+\. With Shift or Alt it belongs to
 * CodeMirror, and Escape is left to the conversion, vim and the dialogs.
 */
export function isZenKey(
  event: Pick<
    KeyboardEvent,
    | "key"
    | "ctrlKey"
    | "metaKey"
    | "altKey"
    | "shiftKey"
    | "isComposing"
    | "repeat"
  >,
): boolean {
  return (
    event.key === "\\" &&
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    !event.isComposing &&
    !event.repeat
  );
}
