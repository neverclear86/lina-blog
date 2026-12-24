// Touching the person, and grabbing to turn them. The bubbles are also shown here.
import type { Director } from "../director";
import { SCRIPT } from "../lines";
import { SHOTS, type Spots } from "../shots";
import { cycle, type Guide } from "./guide";

const root = document.documentElement,
  touchQ = matchMedia("(pointer: coarse)");
/** Order outward from 0: 0, -1, 1, -2, 2 … */
const outward = (lo: number, hi: number) =>
  Array.from({ length: hi - lo + 1 }, (_, n) => lo + n).sort(
    (a, b) => Math.abs(a) - Math.abs(b) || a - b,
  );
/**
 * Candidate places for a bubble. The tail points down, so none is placed below the mouth, except
 * under the chin with the tail up
 */
const ROWS = outward(-40, 6),
  COLS = outward(-44, 44),
  BELOW = outward(0, 16);
/** What it costs a place for a bubble to cover something, beside the area that it covers (px²) */
const COVERS = 600;
/** From what cost on a bubble is so far from its place beside the face that others are tried */
const AWAY = 120;

/** The boxes of the rows that the text of the element takes */
const lines = (el: HTMLElement) => {
  const range = document.createRange();
  range.selectNodeContents(el);
  return [...range.getClientRects()].filter((r) => r.width > 0);
};
/** How many rows the text of the element takes */
const rows = (el: HTMLElement) =>
  new Set(lines(el).map((r) => Math.round(r.top))).size;
/** Wraps a bubble to that width, less what its longest row leaves over */
const wrapTo = (b: HTMLElement, width: number) => {
  b.toggleAttribute("data-fold", true);
  b.style.maxWidth = `${Math.floor(width)}px`;
  const s = getComputedStyle(b),
    // It is still growing to its size as it appears, and the rows are measured as they look
    grown = b.getBoundingClientRect().width / b.offsetWidth || 1,
    text = Math.max(...lines(b).map((r) => r.width)) / grown,
    sides = parseFloat(s.paddingLeft) + parseFloat(s.paddingRight);
  b.style.maxWidth = `${Math.min(width, Math.ceil(text + sides) + 1)}px`;
};

/**
 * Returns a check of whether a row of the element ends inside a word. Looks where the rows actually
 * end, for browsers where breaking by phrase (auto-phrase) does not work and for phrases that do not
 * fit the width
 */
const tearing = (el: HTMLElement) => {
  const text = el.firstChild!,
    range = document.createRange(),
    words =
      typeof Intl.Segmenter === "undefined"
        ? []
        : [
            ...new Intl.Segmenter(document.documentElement.lang, {
              granularity: "word",
            }).segment(el.textContent!),
          ];
  return () =>
    words.some(({ index, segment }) => {
      if (segment.length < 2) return false;
      range.setStart(text, index);
      range.setEnd(text, index + segment.length);
      // The mark for a place to break at (U+200B) has no width, and is no part of a word
      const tops = [...range.getClientRects()]
        .filter((r) => r.width > 0)
        .map((r) => Math.round(r.top));
      return new Set(tops).size > 1;
    });
};

type Who = "lina" | "mia";
const { names, quote, touch: TOUCH } = SCRIPT,
  /** The time spent on one character, relative to Japanese */ PACE =
    SCRIPT.pace / 46;
/** How long to show the short line said on touch (ms) */
const span = (text: string) => 1500 + text.length * 60 * PACE;

export class Touch {
  /** When something was last done */ at = performance.now();
  private poke = document.querySelector<HTMLButtonElement>(".poke")!;
  /** Bubbles. When the two speak one after the other, both stay shown */
  private bubbles = {
    lina: document.querySelector<HTMLElement>(".bubble")!,
  } as Record<Who, HTMLElement>;
  private live = document.querySelector<HTMLElement>("#said")!;
  private angle = document.querySelector<HTMLElement>(".hud i")!;
  private pokes = 0;
  private selfPokes = 0;
  private spun = false;
  /**
   * The amount turned continuously (degrees) and when it was last turned. Turns made in several
   * goes are added together if they follow on
   */
  private turned = {
    sum: 0,
    at: -1e9,
  };
  private timers: Partial<Record<Who, number>> = {};
  private after = 0;
  /** The scroll position when the bubble was shown */ private top = 0;
  private dwell = 0;
  private hold?: {
    id: number;
    x: number;
    y: number;
    on: boolean;
    el: HTMLElement;
  };

  constructor(
    private d: Director,
    private guide: Guide,
    stage: HTMLElement,
    private flow: () => boolean,
  ) {
    this.bubbles.mia = this.bubbles.lina.cloneNode() as HTMLElement;
    this.bubbles.lina.after(this.bubbles.mia);
    // Some of these events can be stopped partway, so receive them first
    for (const e of [
      "pointerdown",
      "pointermove",
      "keydown",
      "wheel",
      "touchstart",
    ])
      addEventListener(e, () => this.wake(), { passive: true, capture: true });
    for (const el of [stage, this.poke]) {
      el.addEventListener("pointerdown", (e) => this.down(e, el));
      el.addEventListener("pointermove", (e) => this.move(e));
    }
    // Letting go outside the person is still letting go
    addEventListener("pointerup", (e) => this.up(e));
    addEventListener("pointercancel", (e) => this.up(e));
    // Bubbles are pinned to the window. When the person moves, put them away instead of leaving
    // them over the text
    addEventListener(
      "scroll",
      () => {
        if (this.flow() && Math.abs(scrollY - this.top) > 24) this.hush();
      },
      { passive: true },
    );
    addEventListener("resize", () => this.hush());
    this.poke.addEventListener("click", (e) => {
      if (e.detail === 0) this.touch(this.who, true);
    });
    this.poke.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      this.hush();
      void d.whirl(e.key === "ArrowRight" ? 1 : -1);
    });
    guide.onlina = (text, to, face) => this.reply(text, to, face);
    // While on the stage, Mia talks in a bubble beside her face
    guide.onmia = (text, ms) => {
      const f = this.d.faceAt("mia", true);
      // If moving to another section, a bubble beside the current face would be left behind at the
      // destination
      return (
        !!f &&
        this.seen &&
        this.d.shot === this.d.target &&
        this.shout(text, f, { who: "mia", ms, sure: true })
      );
    };
    guide.onhush = () => this.hush();
    guide.visible = () => this.seen;
  }
  wake() {
    this.at = performance.now();
  }
  /** Whether a bubble is shown */
  get speaking() {
    return Object.values(this.bubbles).some((b) => b.hasAttribute("data-on"));
  }
  /** Who can be touched in the current section */
  private get who() {
    return this.d.faceAt("lina", true) ? "lina" : "mia";
  }

  /** Whether the face is visible, not hidden behind the text */
  get seen() {
    const f = this.d.faceAt(this.who, true);
    return (
      !this.flow() ||
      (!!f && !this.d.dim && f.y > 50 && f.y < innerHeight * 0.6)
    );
  }

  /** Every frame. Fit the touchable area to the current face */
  frame() {
    const who = this.who,
      f = this.d.faceAt(who),
      label =
        SCRIPT.poke(names[who]) + (this.d.turnable ? SCRIPT.pokeTurn : "");
    this.poke.classList.toggle("off", !f);
    if (this.poke.ariaLabel !== label) this.poke.ariaLabel = label;
    if (f) {
      this.poke.style.width = this.poke.style.height = `${f.r * 2.1}px`;
      this.poke.style.transform = `translate3d(${f.x - f.r * 1.05}px, ${f.y - f.r * 1.25}px, 0)`;
    }
    // Pad the digits so that the text does not move when the numbers change
    const deg = (x: number, n: number) =>
        `${x < -0.5 ? "-" : "+"}${String(Math.abs(Math.round(x))).padStart(n, "0")}°`,
      text = `yaw ${deg(this.d.view.yaw, 3)}  pitch ${deg(this.d.view.pitch, 2)}`;
    if (this.angle.textContent !== text) this.angle.textContent = text;
  }

  /** aloud is set when touched by keyboard. The line is also passed to the screen reader */
  private touch(who: "lina" | "mia", aloud = false) {
    const f = this.d.faceAt(who),
      shot = this.d.shot,
      feel = (face: string | undefined, text: string) => {
        // Restore the face shortly before the line disappears
        void this.d.react(who, face, Math.max(0.4, (span(text) - 300) / 1000));
        this.guide.defer(span(text) + 350);
      };
    // No answer while moving. Only the bubble would be left at the destination
    if (!f || this.d.shot !== this.d.target) return;
    this.wake();
    if (who === "mia") {
      // Mia on the stage answers, like Lina, in a bubble beside her face. The window is some way
      // off, so it is not used
      const l = cycle(TOUCH.self, this.selfPokes++),
        text = (touchQ.matches && l.short) || l.text;
      feel(l.face, text);
      this.shout(text, f, { who: "mia" });
      if (aloud)
        this.live.textContent = quote(
          names.mia,
          text.replaceAll("\n", SCRIPT.wordSpace),
        );
      return;
    }
    const t = cycle(TOUCH.lina, this.pokes++);
    feel(t.face, t.text);
    this.shout(t.text, f);
    if (aloud) this.live.textContent = quote(names.lina, t.text);
    if (this.pokes !== 3) return;
    // Mia speaks around when Lina finishes
    this.after = window.setTimeout(() => {
      if (this.d.shot === shot && this.guide.closed)
        this.guide.say(TOUCH.mia[0], { aloud });
    }, 1300);
  }
  /**
   * A reply to Mia, or a greeting to the visitor. If to is Mia, look her way and also change
   * expression
   */
  private reply(text: string, to: "you" | "mia", face?: string) {
    const f = this.d.faceAt("lina");
    if (!f || !this.seen) return false;
    if (to === "you") {
      this.shout(text, f);
      return true;
    }
    // Show it longer, until someone reading the text notices and finishes reading it. The face
    // also stays as it is until the line disappears
    const ms = 4000 + text.length * 120 * PACE;
    this.shout(text, f, { ms });
    const side =
      this.d.shot === "contact"
        ? 1
        : document.body.dataset.side === "l"
          ? -1
          : 1;
    this.d.look("lina", side);
    // Make the surprised face and the white-eyed face give a start. In profile, the face alone is
    // hard to read
    if (face)
      void this.d.react(
        "lina",
        face,
        ms / 1000 - 0.4,
        face === "wow" || face === "shiro",
      );
    return true;
  }
  hush(who: readonly Who[] = ["lina", "mia"]) {
    for (const w of who) {
      this.bubbles[w].removeAttribute("data-on");
      clearTimeout(this.timers[w]);
      // So that the mouth does not keep moving after the bubble is scrolled away
      this.d.mouth[w].say(0);
    }
    // If only one bubble disappeared because its time ran out, keep the remark scheduled to follow
    if (who.length < 2) return;
    clearTimeout(this.after);
    this.guide.cut();
  }
  /**
   * Show a bubble on the text side of the face. With sure, if the only places would hide the
   * speaker's own face or the list of questions, do not show it and return false
   */
  private shout(
    text: string,
    f: { x: number; y: number; r: number },
    {
      who = "lina",
      ms = span(text),
      avoid = (who === "mia" ? SHOTS[this.d.shot].mia : undefined)?.avoid ??
        SHOTS[this.d.shot].avoid,
      sure = false,
    }: {
      who?: "lina" | "mia";
      ms?: number;
      avoid?: Spots;
      sure?: boolean;
    } = {},
  ) {
    const b = this.bubbles[who];
    this.top = scrollY;
    // Make it appear afresh even when the next line comes while it is shown
    b.removeAttribute("data-on");
    b.removeAttribute("data-fold");
    b.removeAttribute("data-under");
    b.style.maxWidth = "";
    b.textContent = text;
    b.dataset.who = who;
    void b.offsetWidth;
    b.toggleAttribute("data-on", true);
    /** Its width in one row */
    const line = b.offsetWidth,
      beside = this.fold(b, f);
    // In sections with the large name floating behind, and on screens where the text is not split
    // left and right, show it to the right of the face. Only Lina, in the section where the two
    // stand side by side, goes left so as not to cover Mia's head
    const shot = SHOTS[this.d.shot],
      want = (who === "mia" ? shot.mia : undefined)?.bubble ?? shot.bubble,
      /**
       * Whether the layout has the person standing beside the text. Lina on a landscape phone is
       * also shown on the same side as on a wide screen
       */
      wide = who === "lina" ? this.d.side() : !this.flow(),
      left = beside
        ? beside < 0
        : wide
          ? want?.[2] === "l" ||
            (who === "lina" &&
              document.body.dataset.side === "l" &&
              !shot.title)
          : who === "lina" && !!shot.mia,
      room = innerWidth - 12 - (f.x + f.r * 1.12);
    // Beside a face near the edge of the window, a bubble wider than what is left there would be
    // pushed back over the face, so it wraps sooner
    if (!this.flow() && !left && room > 220 && b.offsetWidth > room)
      wrapTo(b, room);
    // Level with the heading, the two would read as one continuous text, so the place is set for
    // each section
    const [dx, dy] = beside ? [1.12, -0.9] : (wide && want) || [1.5, -0.9],
      place = (under = false) => {
        const w = b.offsetWidth;
        return this.spot(
          w,
          b.offsetHeight,
          f,
          under ? f.x - w / 2 : left ? f.x - f.r * dx - w : f.x + f.r * dx,
          f.y + f.r * (under ? 0.95 : dy),
          avoid,
          this.bubbles[who === "mia" ? "lina" : "mia"],
          under,
        );
      };
    /**
     * What a place costs with the line wrapped as it is now. A third row is worth it only to keep
     * from covering something
     */
    const price = (at: { cost: number }) =>
      at.cost + Math.max(0, rows(b) - 2) * COVERS * 0.7;
    /** Looks for a cheaper place than that one with the line wrapped to parts of its width */
    const wrap = (
      best: ReturnType<typeof place>,
      full: number,
      gain: number,
      under = false,
    ) => {
      const was = b.style.maxWidth,
        folded = b.hasAttribute("data-fold"),
        torn = tearing(b);
      let width = "",
        least = price(best) - gain;
      for (const k of [0.9, 0.8, 0.7, 0.6]) {
        wrapTo(b, full * k);
        const next = place(under),
          cost = price(next);
        if (cost >= least || torn()) continue;
        best = next;
        least = cost;
        width = b.style.maxWidth;
      }
      b.toggleAttribute("data-fold", folded || !!width);
      b.style.maxWidth = width || was;
      return best;
    };
    let best = place();
    // On a phone, a small face right below the menu has no room above it, and beside a large one
    // there may be so little that the line is cut into three rows. Under the chin it has room
    if (this.flow() && (rows(b) > 2 || best.cost >= COVERS)) {
      const was = b.style.maxWidth,
        folded = b.hasAttribute("data-fold"),
        cost = price(best);
      b.removeAttribute("data-fold");
      b.style.maxWidth = "";
      let next = place(true);
      if (next.cost >= AWAY) next = wrap(next, line, AWAY / 3, true);
      if (price(next) < cost) {
        best = next;
        b.toggleAttribute("data-under", true);
      } else {
        b.toggleAttribute("data-fold", folded);
        b.style.maxWidth = was;
      }
    }
    // There may be no free place near the face. Wrapped narrower, it may still find one
    if (best.cost >= AWAY && !this.flow()) best = wrap(best, line, AWAY / 3);
    const { x, y } = best,
      w = b.offsetWidth;
    if (sure && this.flow() && this.hides(x, y, w, b.offsetHeight, f)) {
      this.hush([who]);
      return false;
    }
    // Attach the tail directly under the speaking face, or at the nearest end, and tilt it toward
    // the face
    const foot = 18,
      end = 14,
      at = Math.max(end, Math.min(w - end - foot, f.x - x - foot / 2)),
      lean = Math.max(-5, Math.min(foot + 5, f.x - x - at));
    b.style.setProperty("--at", `${Math.round(at)}px`);
    b.style.setProperty("--lean", `${Math.round(lean)}px`);
    // Set the position with translate. With transform, the scaling on appearance would move the
    // position too
    b.style.translate = `${Math.round(x)}px ${Math.round(y)}px`;
    if (!this.d.calm)
      this.d.mouth[who].say(Math.min(1.2, text.length * 0.09 * PACE));
    clearTimeout(this.timers[who]);
    this.timers[who] = window.setTimeout(() => this.hush([who]), ms);
    return true;
  }
  /**
   * Lina on a narrow screen. When the head reaches just below the top bar and there is not one
   * line of room above the face, wrap to a width that fits on the wider side of the face. Returns
   * the side to show it on (-1 for left, 1 for right), or 0 if not wrapping
   */
  private fold(b: HTMLElement, f: { x: number; y: number; r: number }) {
    if (b.dataset.who !== "lina" || !this.flow()) return 0;
    let lo = 12,
      hi = innerWidth - 12;
    const duo = !!SHOTS[this.d.shot].mia,
      other = this.bubbles.mia;
    if (duo) {
      // In the section where the two stand side by side, fit it short of Mia only while Mia is
      // talking
      if (this.d.side() || !other.hasAttribute("data-on")) return 0;
      hi = other.getBoundingClientRect().left - 6;
      if (hi - lo >= b.offsetWidth || hi - lo < 116) return 0;
    } else if (f.y - f.r * 1.05 - b.offsetHeight >= 72) return 0;
    else if (this.d.side()) {
      // On a landscape phone, up to short of the text
      const c = document.querySelector(`#${this.d.shot} .col`)!,
        r = c.getBoundingClientRect(),
        s = getComputedStyle(c);
      if (document.body.dataset.side === "r")
        hi = r.left + parseFloat(s.paddingLeft) - 8;
      else lo = r.right - parseFloat(s.paddingRight) + 8;
    }
    const left = f.x - f.r * 1.12 - lo,
      right = hi - f.x - f.r * 1.12,
      room = Math.floor(duo ? hi - lo : Math.max(left, right));
    if (room < 96) return 0;
    b.toggleAttribute("data-fold", true);
    // Among the widths that do not break inside a word, pick the narrowest of those with the
    // fewest lines
    const torn = tearing(b);
    let best = room,
      least = Infinity;
    // Rather than cut a word, take more width even if it overlaps the hair a little
    for (let w = room + Math.round(duo ? 0 : f.r * 0.3); w > 80; w -= 6) {
      b.style.maxWidth = `${w}px`;
      const cost =
        (torn() ? 1e4 : 0) +
        b.offsetHeight * 10 +
        Math.max(0, w - room) * 20 +
        w / 100;
      if (cost < least) [best, least] = [w, cost];
    }
    wrapTo(b, best);
    return duo ? 0 : left > right ? -1 : 1;
  }
  /**
   * Whether showing it there would hide 30% or more of the middle of the face, or put it under the
   * open list of questions
   */
  private hides(
    x: number,
    y: number,
    w: number,
    h: number,
    f: { x: number; y: number; r: number },
  ) {
    const over = (a: number, b: number, c: number, d: number) =>
        Math.max(0, Math.min(x + w, c) - Math.max(x, a)) *
        Math.max(0, Math.min(y + h - 11, d) - Math.max(y, b)),
      k = f.r * 0.7,
      l = document
        .querySelector(".asks:not([hidden])")
        ?.getBoundingClientRect();
    return (
      over(f.x - k, f.y - k, f.x + k, f.y + k) > 0.3 * (2 * k) ** 2 ||
      (!!l && over(l.left, l.top, l.right, l.bottom) > 0)
    );
  }
  /**
   * The place for a bubble: find the spot nearest to where it wants to be that does not overlap
   * the text, faces, hands, menu or the other's bubble. Its cost is at least COVERS when there is
   * no such spot
   */
  private spot(
    w: number,
    h: number,
    f: { x: number; y: number; r: number },
    x0: number,
    y0: number,
    avoid: Spots = [],
    other?: HTMLElement,
    under = false,
  ) {
    type Box = readonly [number, number, number, number];
    const box = (r: DOMRect, m: number): Box => [
        r.left - m,
        r.top - m,
        r.right + m,
        r.bottom + m,
      ],
      ball = (x: number, y: number, r: number): Box => [
        x - r,
        y - r,
        x + r,
        y + r,
      ],
      range = document.createRange(),
      walls: Box[] = [
        ...[...document.querySelectorAll(`#${this.d.shot} .col > *`)].flatMap(
          (el) => {
            range.selectNodeContents(el);
            return [...range.getClientRects()]
              .filter((r) => r.width > 2)
              .flatMap((r) =>
                // Coming close to the large letters is bad, but lying on them is worse
                el.matches("h1, h2") ? [box(r, 26), box(r, 6)] : [box(r, 8)],
              );
          },
        ),
        // Right under the menu it would look like a part of it
        ...[...document.querySelectorAll(".logo, .prompt, .tabs, .hud")].map(
          (el) => box(el.getBoundingClientRect(), el.matches(".hud") ? 6 : 24),
        ),
        ...avoid.map(([x, y, r]) =>
          ball(f.x + x * f.r, f.y + y * f.r, r * f.r),
        ),
        ...(other?.hasAttribute("data-on")
          ? [box(other.getBoundingClientRect(), 6)]
          : []),
      ];
    // Avoid not just the face but the outline of the hair too. On a wide screen there is room
    // above and beside the head. Only in close-up cuts may it overlap the hair a little
    const head = this.flow() ? 1.05 : (SHOTS[this.d.shot].head ?? 1.2),
      faces = (["lina", "mia"] as const).flatMap((who) => {
        const q = this.d.faceAt(who, true);
        // The face itself, and up to the outline of the hair
        return q
          ? [
              [
                q.x,
                q.y,
                q.r * 1.05,
                q.y - q.r * (head - 1.05),
                q.r * head,
              ] as const,
            ]
          : [];
      }),
      // In sections with the text on the right, do not show it over or beyond the text. Far away,
      // it is unclear whose words they are
      edge =
        this.d.side() && document.body.dataset.side === "r"
          ? document
              .querySelector(`#${this.d.shot} .col`)!
              .getBoundingClientRect().left
          : Infinity;
    const maxX = innerWidth - w - 12,
      // On a wide screen it may go up as far as between the logo and the menu (both are among the
      // things avoided)
      minY = this.flow() ? 76 : 14,
      clamp = (v: number, a: number, b: number) =>
        Math.max(a, Math.min(Math.max(a, b), v)),
      step = f.r * 0.125;
    let best = [clamp(x0, 12, maxX), Math.max(minY, y0)] as [number, number],
      least = Infinity;
    for (const i of under ? BELOW : ROWS)
      for (const j of COLS) {
        const x = clamp(x0 + j * step, 12, maxX),
          y = Math.max(minY, y0 + i * step);
        // The tip of the tail, and how much farther it is from the mouth than it has to be
        const drop = (under ? y : y + h) - f.y - f.r * 0.45,
          tip = Math.hypot(f.x - clamp(f.x, x + 9, x + w - 9), drop);
        let cost =
          Math.hypot(x - x0, (y - y0) * 1.2) +
          Math.max(0, tip - f.r * 1.7) * 3 +
          // Pointing down from below the mouth, it would point at the chest
          (under ? 0 : Math.max(0, drop - f.r * 0.5) * 3);
        // Spots are examined from near to far, so one farther than the best found needs no overlap
        // count
        if (cost >= least) continue;
        for (const [a, b, c, d] of walls) {
          if (x >= c || a >= x + w || y >= d || b >= y + h) continue;
          cost +=
            COVERS +
            (Math.min(x + w, c) - Math.max(x, a)) *
              (Math.min(y + h, d) - Math.max(y, b));
          if (cost >= least) break;
        }
        if (cost >= least) continue;
        // Even on a narrow screen where it must overlap something, never hide a face. Overlaps are
        // added as areas (px²), so use a value that is always larger than those. It may overlap
        // the hair a little if there is no other room
        for (const [u, v, r, v2, r2] of faces) {
          const gap = (cy: number) =>
            Math.hypot(
              u - Math.max(x, Math.min(x + w, u)),
              cy - Math.max(y, Math.min(y + h, cy)),
            );
          // On a narrow screen any spot may overlap a little. With equal weight the nearest spot
          // (right above the face) would be chosen, so compare by the fraction covered
          if (this.flow()) {
            // The top of the head is hair, which may be covered rather than a hand
            const o =
              Math.max(0, Math.min(x + w, u + r) - Math.max(x, u - r)) *
              Math.max(0, Math.min(y + h, v + r) - Math.max(y, v - r * 0.6));
            cost += (1e6 * o) / (4 * r * r);
          } else if (gap(v) < r) cost += 1e6;
          cost += Math.max(0, r2 - gap(v2)) * 14;
        }
        // On a narrow screen, going over the text farther away is worse than overlapping the hair
        // a little
        if (x + w / 2 > edge) cost += this.flow() ? 2e5 : 1500;
        if (cost < least) {
          least = cost;
          best = [x, y];
        }
      }
    return { x: best[0], y: best[1], cost: least };
  }
  private down(e: PointerEvent, el: HTMLElement) {
    if (e.isPrimary && e.button === 0)
      this.hold = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        on: false,
        el,
      };
  }
  private move(e: PointerEvent) {
    const h = this.hold,
      d = this.d;
    if (!h || e.pointerId !== h.id) {
      // When a touch seems likely, load the film used for turning
      clearTimeout(this.dwell);
      if (e.pointerType === "mouse")
        this.dwell = window.setTimeout(() => {
          if (
            d.turnable &&
            typeof VideoDecoder !== "undefined" &&
            d.phase === "idle" &&
            d.over(e.clientX, e.clientY)
          )
            void d
              .turnOf(d.shot)
              .load()
              .catch(() => {});
        }, 180);
      return;
    }
    // When the button was released but the notification never arrived
    if (e.pointerType === "mouse" && !(e.buttons & 1)) return this.up(e);
    const dx = e.clientX - h.x;
    if (!h.on) {
      if (Math.abs(dx) < 5) return;
      if (!d.turnable || !d.grab()) {
        this.hold = undefined;
        return;
      }
      h.on = true;
      h.el.setPointerCapture(e.pointerId);
      root.classList.add("turning");
      this.hush();
    }
    // From the front to the back in half a wide window, or in most of a phone
    const deg = (dx * 650) / Math.min(1500, Math.max(1030, innerWidth));
    d.drag(deg);
    const now = performance.now(),
      t = this.turned;
    t.sum = (now - t.at < 6000 ? t.sum : 0) + Math.abs(deg);
    t.at = now;
    h.x = e.clientX;
  }
  private up(e: PointerEvent) {
    const h = this.hold;
    if (!h || e.pointerId !== h.id) return;
    this.hold = undefined;
    root.classList.remove("turning");
    if (h.on) {
      this.d.release();
      if (this.turned.sum > 420 && !this.spun) {
        this.spun = true;
        this.guide.say(TOUCH.spun[0], { aloud: false });
      }
      return;
    }
    // Releasing somewhere other than where the press began does not count as a touch
    if (
      e.type !== "pointerup" ||
      e.target !== h.el ||
      Math.hypot(e.clientX - h.x, e.clientY - h.y) > 12
    )
      return;
    if (!this.d.over(e.clientX, e.clientY)) return;
    // In the section where the two stand side by side, the one nearer the pressed spot
    const [near] = (["lina", "mia"] as const)
      .flatMap((who) => {
        const f = this.d.faceAt(who);
        return f ? [{ who, off: Math.abs(e.clientX - f.x) }] : [];
      })
      .sort((a, b) => a.off - b.off);
    if (near) this.touch(near.who);
  }
}
