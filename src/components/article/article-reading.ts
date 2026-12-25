/**
 * Script of the page of a post that follows the reader. It sets `--reading-progress` on `<html>` for
 * the line under the site header, which it reveals when the page is long enough to scroll, and moves
 * `aria-current="location"` to the link of the `h2` that the reader is in in the table of contents,
 * which it scrolls to that link when the list is taller than the window. It does its work once when the
 * module runs and again in the next frame after a `scroll`, a `resize` or the `load` of the page. A
 * post whose `.article-body` is missing is left alone.
 */
import { oncePerFrame } from "../site/once-per-frame";
import { currentHeadingIndex, readingProgress } from "./reading-progress";

/**
 * Scrolls `list` by itself, and not the page, so that `item` is inside it with a part of its
 * neighbor. Nothing moves when the item is already there.
 */
function showInside(item: HTMLElement, list: HTMLElement): void {
  const { top, bottom, height } = item.getBoundingClientRect();
  const box = list.getBoundingClientRect();
  if (top - height < box.top) list.scrollTop -= box.top - top + height;
  else if (bottom + height > box.bottom)
    list.scrollTop += bottom + height - box.bottom;
}

const body = document.querySelector<HTMLElement>(".article-body");
if (body) {
  const links = [
    ...document.querySelectorAll<HTMLAnchorElement>(".toc-side .toc a"),
  ];
  // `a.hash` percent-encodes a Japanese id, which `getElementById` does not find.
  const ids = links.map((link) => link.getAttribute("href")?.slice(1) ?? "");
  const header = document.querySelector<HTMLElement>(".site-header");
  const meters = document.querySelectorAll<HTMLElement>(
    "[data-reading-progress]",
  );
  let current = -1;
  const update = () => {
    const scrollY = window.scrollY;
    const rect = body.getBoundingClientRect();
    const maxScroll =
      document.documentElement.scrollHeight - window.innerHeight;
    // A page that does not scroll would show a full line from the start.
    for (const meter of meters) meter.hidden = maxScroll <= 0;
    const progress = readingProgress(scrollY, {
      bodyTop: rect.top + scrollY,
      bodyBottom: rect.bottom + scrollY,
      headerBottom: header?.getBoundingClientRect().bottom ?? 0,
      viewportHeight: window.innerHeight,
      maxScroll,
    });
    document.documentElement.style.setProperty(
      "--reading-progress",
      progress.toFixed(3),
    );
    const tops = ids.map(
      (id) => document.getElementById(id)?.getBoundingClientRect().top ?? null,
    );
    const index = currentHeadingIndex(tops, scrollY, progress);
    if (index === current) return;
    current = index;
    links.forEach((link, i) => {
      if (i === index) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
    const link = links[index];
    if (link?.parentElement) showInside(link, link.parentElement);
  };
  const schedule = oncePerFrame(update);
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule);
  addEventListener("load", schedule);
  update();
}
