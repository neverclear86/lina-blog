/**
 * URLs of the files under `public/stage/` that the stage fetches: the films that lead from one
 * section to the next, the layered pictures that move while a section is open, and the outlines of
 * the lettering on the walls.
 */

/** The version of the files, which the inline script of the page leaves here (`./boot`). */
const version = window.linaStage?.version ?? "";

/**
 * Returns the URL of `path` under `public/stage/`, such as `/stage/films/hero_about.bin?1a2b3c4d`.
 * The query is the version of the files, so a browser may keep them (`public/_headers`) and
 * still gets new ones after they change.
 */
export function stageAsset(path: string): string {
  return `/stage/${path}?${version}`;
}
