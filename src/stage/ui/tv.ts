/**
 * The newest videos: one in the large window and a list of three beside it. Rest on a video of the
 * list, and the large window switches to it.
 */
import {
  FIRST_VIDEO,
  type ThumbnailSize,
  type TopVideo,
  thumbnailUrl,
  watchUrl,
} from "../../lib/youtube/featured-videos";
import type { NewestVideos, TitleFont } from "../../lib/youtube/newest-videos";
import { phrases } from "./phrase";

/** Shows `video` on `link`, the large window or a video of the list. */
function put(link: HTMLAnchorElement, video: TopVideo, size: ThumbnailSize) {
  const img = link.querySelector("img")!,
    src = thumbnailUrl(video.id, size),
    title = link.querySelector<HTMLElement>(".t")!;
  link.href = watchUrl(video.id);
  if (img.src !== src) img.src = src;
  link.querySelector(".d")!.textContent = video.mark;
  title.textContent = video.title;
  phrases([title]);
}

/** Returns the video that `link` shows. */
const read = (link: HTMLAnchorElement): TopVideo => ({
  id: new URL(link.href).searchParams.get("v")!,
  title: link.querySelector(".t")!.textContent!.trim(),
  mark: link.querySelector(".d")!.textContent!,
});

/** Adds a font for the titles under the name that `css/contents.css` has for it. */
async function learn({ weight, range, data }: TitleFont) {
  const font = new FontFace(
    "Stage Videos",
    Uint8Array.from(atob(data), (byte) => byte.charCodeAt(0)),
    { weight: String(weight), unicodeRange: range },
  );
  document.fonts.add(await font.load());
}

/**
 * Starts the list of videos in `box`. Returns a function that turns the large window to the video
 * that Mia names when asked what to watch, and leaves it there.
 */
export function tv(box: HTMLElement) {
  const big = box.querySelector<HTMLAnchorElement>(".feat")!,
    img = big.querySelector("img")!,
    list = [...box.querySelectorAll<HTMLAnchorElement>(".vids a")];
  /** What the large window goes back to */
  let home = read(big),
    named = false,
    back = 0;
  const show = (video: TopVideo) => {
    clearTimeout(back);
    if (big.href === watchUrl(video.id)) return;
    // The small picture is already at hand, so it is shown first and swapped when the large one
    // arrives. For a video without a large one, YouTube answers with a grey picture smaller than
    // the small one
    put(big, video, "mqdefault");
    const next = new Image();
    next.onload = () => {
      if (big.href === watchUrl(video.id))
        img.src =
          next.naturalWidth > 320
            ? next.src
            : thumbnailUrl(video.id, "hqdefault");
    };
    next.src = thumbnailUrl(video.id, "maxresdefault");
    // Distort it sideways for an instant, as if the input had switched
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      img.animate(
        [
          {
            transform: "translateX(-1.6%) scale(1.03)",
            filter: "brightness(1.7) contrast(1.3)",
          },
          {
            transform: "translateX(1%) scale(1.02)",
            filter: "brightness(.7)",
            offset: 0.35,
          },
          { transform: "none", filter: "none" },
        ],
        { duration: 170, easing: "steps(4)" },
      );
  };
  for (const link of list) {
    const on = () => show(read(link)),
      off = () => {
        clearTimeout(back);
        back = window.setTimeout(() => show(home), 260);
      };
    link.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "mouse") on();
    });
    link.addEventListener("focus", on);
    link.addEventListener("pointerleave", off);
    link.addEventListener("blur", off);
  }
  big.addEventListener("pointerenter", () => clearTimeout(back));
  big.addEventListener("pointerleave", () => {
    back = window.setTimeout(() => show(home), 400);
  });

  /** Replaces the videos of the build with those that the channel has now */
  const refresh = async () => {
    const answer = await fetch("/api/videos", { priority: "low" });
    if (!answer.ok) return;
    const { videos, large, fonts }: NewestVideos = await answer.json();
    await Promise.allSettled(fonts.map(learn));
    // Not while the visitor is choosing: another video would slip under the cursor
    while (box.matches(":hover, :focus-within"))
      await new Promise((done) => setTimeout(done, 300));
    const [first, ...others] = videos;
    if (!named) {
      home = first;
      put(big, first, large ? "maxresdefault" : "hqdefault");
    }
    for (const [i, link] of list.entries()) put(link, others[i], "mqdefault");
  };
  // Without an answer, the videos of the build stay
  refresh().catch(() => {});

  return () => {
    named = true;
    home = FIRST_VIDEO;
    show(home);
  };
}
