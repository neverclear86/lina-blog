/**
 * The inline script in the `<head>` of the top page (`src/layouts/StageLayout.astro`). It runs
 * before the stylesheet and the module script of the stage arrive.
 */

/** What `stageBootScript` leaves on `window` for `director.ts` and `assets.ts`. */
export interface StageChoice {
  /** Suffix of the layered pictures: "" or "@2", for a fine screen. */
  set: "" | "@2";
  /**
   * Suffixes of the films, "" (660p), "@2" (1080p) or "@3" (1600p): the one to start with, and the
   * best one to change to when the connection turns out to be fast.
   */
  films: [string, string];
  /** Version of the files under `public/stage/`, the query of their URLs. */
  version: string;
}

declare global {
  interface Window {
    linaStage?: StageChoice;
  }
}

/** The sections after the first one, which a `#fragment` can open. */
const LINKED = ["about", "blog", "watch", "mia", "contact"];

/**
 * Returns the source of the inline script. It does two things:
 *
 * 1. Puts classes on `<html>`. `opening` holds the text back until the light comes on; if the stage
 *    has not started after 1.5 seconds it is removed and `poster` shows a still picture with the
 *    text of the section in the `#fragment`. After 8 seconds without the stage, `js` is removed
 *    too, and the page reads as a plain page.
 * 2. Chooses the sizes of the pictures and films for the screen, the machine and the connection,
 *    leaves the choice in `window.linaStage`, and starts to fetch what the first section needs. A
 *    phone starts with the small films and gets larger ones once its connection turned out to be
 *    fast, which `localStorage` remembers under `fast`. The estimate of the browser
 *    (`connection.downlink`) is not used, because it is low after light pages. The film of the
 *    opening is by far the largest file, so it is fetched with a low priority: on a slow connection
 *    the scripts and the fonts pass it. A phone shows the text before the stage, so there nothing
 *    of the stage is fetched before the first paint.
 *
 * It is a plain string, like `THEME_SCRIPT` in `src/lib/theme.ts`, so that `astro.config.mjs` can
 * compute its CSP hash from the same text that the page carries.
 *
 * @param version Version of the files under `public/stage/`, the query of their URLs.
 */
export function stageBootScript(version: string): string {
  return `(() => {
  const root = document.documentElement;
  const hash = location.hash.slice(1);
  const linked = ${JSON.stringify(LINKED)}.includes(hash);
  root.classList.add("js", "opening", "mute");
  setTimeout(() => {
    if (root.classList.contains("alive")) return;
    const section = linked && document.getElementById(hash);
    if (section) {
      document.querySelector("[data-on]").removeAttribute("data-on");
      section.setAttribute("data-on", "");
      document.body.dataset.shot = hash;
      section.scrollIntoView();
      for (const link of document.querySelectorAll("link[rel=stylesheet]")) {
        link.addEventListener("load", () => section.scrollIntoView());
      }
    }
    root.classList.remove("opening");
    if (section || !hash) root.classList.add("poster");
  }, 1500);
  setTimeout(() => {
    if (!root.classList.contains("alive")) root.classList.remove("js");
  }, 8000);

  const connection = navigator.connection || {};
  const memory = navigator.deviceMemory || 8;
  const large = Math.min(screen.width, screen.height) > 700;
  const slow = connection.saveData || /2g|3g/.test(connection.effectiveType) || memory < 4;
  let fast = large;
  try {
    fast = fast || localStorage.getItem("fast");
  } catch {}
  const fine = screen.height * Math.min(devicePixelRatio, 2) > 1240 && large && memory > 4 && !connection.saveData;
  const set = fine ? "@2" : "";
  const best = slow ? "" : fine && (navigator.hardwareConcurrency || 4) > 7 ? "@3" : "@2";
  const first = fast ? best : "";
  window.linaStage = { set, films: [first, best], version: "${version}" };
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const files = ["rigs/" + (linked ? hash : "hero") + set + ".bin", "type.bin"];
  if (!linked && !calm) files.push("films/intro_hero" + first + ".bin");
  const fetchFiles = () => {
    for (const file of files) {
      const link = document.createElement("link");
      link.rel = "preload";
      link.as = "fetch";
      link.crossOrigin = "";
      link.href = "/stage/" + file + "?${version}";
      if (file.startsWith("films/")) link.fetchPriority = "low";
      document.head.append(link);
    }
  };
  if (large) fetchFiles();
  else requestAnimationFrame(() => setTimeout(fetchFiles));
})();`;
}
