// The list of videos. Rest on a small screen and the large screen switches to that video.
export function tv(box: HTMLElement) {
  const big = box.querySelector<HTMLAnchorElement>(".feat")!,
    img = big.querySelector("img")!,
    len = big.querySelector<HTMLElement>(".d")!,
    cap = box.querySelector<HTMLElement>(".cap")!;
  const large = (src: string) => src.replace("mqdefault", "maxresdefault");
  const home = {
    href: big.href,
    small: img.src.replace("maxresdefault", "mqdefault"),
    len: len.textContent!,
    title: cap.textContent!,
    note: big.dataset.note,
  };
  let back = 0;
  const show = (v: typeof home) => {
    clearTimeout(back);
    if (big.href === v.href) return;
    // The destination and title are always changed together. For the picture, the small one
    // already at hand is shown first and swapped when the large one arrives. A video without a
    // large one answers with a grey picture smaller than the small one
    big.href = v.href;
    if (v.note) big.dataset.note = v.note;
    else delete big.dataset.note;
    len.textContent = v.len;
    cap.textContent = v.title;
    img.src = v.small;
    const next = new Image();
    next.onload = () => {
      if (big.href === v.href && next.naturalWidth > 320) img.src = next.src;
    };
    next.src = large(v.small);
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
  for (const a of box.querySelectorAll<HTMLAnchorElement>(".vids a")) {
    const v = {
      href: a.href,
      small: a.querySelector("img")!.src,
      len: a.querySelector(".d")!.textContent!,
      title: a.querySelector(".t")!.textContent!,
      note: a.dataset.note,
    };
    const on = () => show(v),
      off = () => {
        clearTimeout(back);
        back = window.setTimeout(() => show(home), 260);
      };
    a.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "mouse") on();
    });
    a.addEventListener("focus", on);
    a.addEventListener("pointerleave", off);
    a.addEventListener("blur", off);
  }
  big.addEventListener("pointerenter", () => clearTimeout(back));
  big.addEventListener("pointerleave", () => {
    back = window.setTimeout(() => show(home), 400);
  });
}
