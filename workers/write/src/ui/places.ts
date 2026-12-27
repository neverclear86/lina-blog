import { findSlug, isSameArticle } from "../sync/slug";

/** Where the author was in each article, on this device. */
export type Whereabouts = { cursor: number | null; first: number };

const KEY = "write:places";
/** The articles that were left last. The others are not worth the room. */
const KEPT = 50;

function read(): [slug: string, place: Whereabouts][] {
  try {
    const places = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(places) ? places : [];
  } catch {
    return [];
  }
}

export function placeOf(slug: string): Whereabouts | null {
  const places = new Map(read());
  return places.get(findSlug(slug, places.keys()) ?? slug) ?? null;
}

export function keepPlace(slug: string, place: Whereabouts): void {
  const others = read().filter(([other]) => !isSameArticle(other, slug));
  try {
    localStorage.setItem(
      KEY,
      JSON.stringify([[slug, place], ...others].slice(0, KEPT)),
    );
  } catch {
    // Without room, the article opens at its start.
  }
}
