/**
 * Which files are the stage of the top page, for the tests of the style rules that the rest of the
 * site shares.
 */

/**
 * Returns whether the file at `path` under `src/` is part of the stage (`src/stage/`). The tests of
 * the breakpoints, the page width, `--header-h` and `--ease-out`, and `transition: none` leave it
 * out, because its page has only its own CSS (`src/stage/stage.css`, without `global.css`): it sizes
 * everything in `rem` and `em`, its breakpoints are in `em` so that they follow the reader's text
 * size, and it stops its movement in its own way.
 */
export function isStage(path: string): boolean {
  return path.startsWith("stage/");
}
