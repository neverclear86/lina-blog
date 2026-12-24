// Moving between sections. On a wide screen the wheel and keys swap one section at a time. On a
// narrow screen the content simply flows.
import { clamp } from "../gl/core";
import { ORDER, type ShotId } from "../shots";

/** How far the wheel must be rolled to advance (px) */
const NOTCH = 45;
/** A break in input this long means what follows is a new roll of the wheel (ms) */
const REST = 120;
const touchQ = matchMedia("(pointer: coarse)");

export class Pager {
  /** The section being read */ now?: ShotId;
  /** The section being read has changed */ onread: (id: ShotId) => void =
    () => {};
  /**
   * The section that should be on the stage has changed. On a narrow screen this changes early, as
   * soon as the next section comes into view
   */
  onstage: (id: ShotId) => void = () => {};
  /** How far the wheel has been partly rolled (-1 to 1) */ onnudge: (
    q: number,
  ) => void = () => {};
  /**
   * Before a jump to a distant section on a flowing screen. The handler calls go once it has
   * covered the window; false if it will not cover
   */
  onleap: (id: ShotId, dir: number, go: () => void) => boolean = () => false;
  /** Just before the text is scrolled in one go (when jumping by the menu or a command) */
  onjump: (id: ShotId) => void = () => {};
  /** Arrived at a section that was chosen without a pointer: with the keyboard or a screen reader */
  onpick: (id: ShotId) => void = () => {};
  /** Whether a scroll in one go is under way. Read inside onstage and onread */ leaping = false;
  /** When the page itself last scrolled to a section (ms) */ led = 0;
  /** On the last section, the visitor scrolled onward twice in a row */
  onend: () => void = () => {};
  /** When the dead end was last hit on the last section */ private ended =
    -1e9;
  /** When the current section was reached */ private came = -1e9;
  /**
   * Whether the current roll of the wheel was started again after pausing. false if the wheel has
   * simply kept turning
   */
  private fresh = false;
  private stage?: ShotId;
  private heap = 0;
  private last = 0;
  private avg = 0;
  private stepped = -1e9;
  private locked = false;
  private ease = 0;
  /** How many times in a row a wheel with small notches has been rolled the same way */
  private solo = 0;
  private dir = 0;
  /**
   * On a flowing screen, the place being read (section and the fraction within it). The same spot
   * stays in view even when the screen is rotated
   */
  private place?: {
    id: ShotId;
    k: number;
  };
  private width = innerWidth;
  /** Whether the content was flowing until just now */ private flowed = false;

  constructor(
    readonly secs: Record<ShotId, HTMLElement>,
    /** Whether the content flows on this screen */ readonly flow: () => boolean,
  ) {}

  /** Start listening. May be called without waiting for the assets to load */
  listen() {
    this.flowed = this.flow();
    addEventListener("scroll", () => this.sync(), { passive: true });
    addEventListener("wheel", (e) => this.wheel(e), { passive: false });
    addEventListener("keydown", (e) => this.key(e));
    // An unknown # moves nowhere
    addEventListener("popstate", () => {
      const id = location.hash ? this.fromHash() : "hero";
      if (id) void this.jump(id, false);
    });
    addEventListener("resize", () => this.resize());
    // When Tab enters the content of a hidden section, move to that section
    addEventListener("focusin", (e) => this.follow(e.target as Element));
    // If text found by in-page search is in a hidden section, move there
    document.addEventListener("selectionchange", () => {
      const s = getSelection();
      if (s?.rangeCount && !s.isCollapsed)
        this.follow(s.anchorNode?.parentElement);
    });
    for (const a of document.querySelectorAll<HTMLAnchorElement>(
      'a[href^="#"]',
    ))
      a.addEventListener("click", (e) => {
        const id = a.hash.slice(1) as ShotId;
        if (!this.secs[id] || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)
          return;
        e.preventDefault();
        const moved = this.jump(id);
        // Enter on a link, or a screen reader: no pointer was pressed
        if (!e.detail) void moved.then(() => this.onpick(id));
      });
  }
  private follow(el?: Element | null) {
    const s = el?.closest("section");
    if (s && !this.flow() && s.id !== this.now)
      void this.jump(s.id as ShotId, false);
  }
  private resize() {
    const p = this.place,
      turned = this.width !== innerWidth;
    this.width = innerWidth;
    // Stay on the current section also when the screen switches between one section at a time and
    // flowing
    const swapped = this.flowed !== this.flow();
    this.flowed = this.flow();
    if (this.now && (swapped || !this.flow())) this.top(this.now);
    else if (p && turned) {
      const el = this.secs[p.id];
      scrollTo({
        top: el.offsetTop + el.offsetHeight * p.k - innerHeight * 0.3,
        behavior: "instant",
      });
    }
    this.sync();
  }

  fromHash(): ShotId | undefined {
    const id = location.hash.slice(1) as ShotId;
    return Object.hasOwn(this.secs, id) ? id : undefined;
  }
  private top(id: ShotId) {
    this.led = performance.now();
    let y = this.secs[id].offsetTop;
    // On a flowing screen, aligning to the top of the section alone would cut off what the visitor
    // came to see (data-show) at the bottom. Scroll further, as far as the heading stays visible
    const el = this.flow() && this.secs[id].querySelector("[data-show]");
    if (el) {
      const at = (e: Element) => e.getBoundingClientRect(),
        base = at(this.secs[id]).top;
      y += Math.max(
        0,
        Math.min(
          at(el).bottom - base - innerHeight + 12,
          at(this.secs[id].querySelector("h1, h2")!).top - base - 72,
        ),
      );
    }
    scrollTo({ top: y, behavior: "instant" });
  }
  private url(id: ShotId) {
    return id === "hero" ? location.pathname + location.search : `#${id}`;
  }
  /**
   * If push is false, no history entry is added for the back button. The returned promise resolves
   * once the text has been scrolled
   */
  jump(id: ShotId, push = true) {
    return new Promise<void>((done) => {
      const far = ORDER.indexOf(id) - ORDER.indexOf(this.now ?? id),
        go = () => {
          if (push && id !== this.now)
            history.pushState(null, "", this.url(id));
          this.leaping = true;
          this.onjump(id);
          this.top(id);
          this.sync();
          this.leaping = false;
          done();
        };
      if (
        !(
          push &&
          this.flow() &&
          Math.abs(far) > 1 &&
          this.onleap(id, Math.sign(far), go)
        )
      )
        go();
    });
  }
  private step(dir: number, wheel = false) {
    const i = ORDER.indexOf(this.now ?? "hero") + dir,
      t = performance.now();
    if (ORDER[i]) {
      this.ended = -1e9;
      return void this.jump(ORDER[i], false);
    }
    this.nudge(dir * 0.5);
    if (dir < 0 || !wheel) return;
    // Do not go back just because the wheel kept turning with the momentum of arriving. Only for
    // someone who, after the text appeared on arrival (the camera takes about 2 seconds to
    // arrive), paused and then scrolled twice in a row
    if (!this.fresh || t - this.came < 3000) return;
    if (t - this.ended < 2600) {
      this.ended = -1e9;
      this.onend();
    } else this.ended = t;
  }

  /** The section that reaches the point at k of the window height */
  private under(k: number): ShotId {
    const y = innerHeight * k;
    let id: ShotId = "hero";
    for (const s of ORDER)
      if (this.secs[s].getBoundingClientRect().top <= y) id = s;
    return id;
  }
  sync() {
    let id: ShotId, on: ShotId;
    if (this.flow()) {
      id = this.under(0.55);
      on = this.under(0.92);
      if (this.width === innerWidth) {
        const at = this.under(0.3),
          r = this.secs[at].getBoundingClientRect();
        this.place = {
          id: at,
          k: (innerHeight * 0.3 - r.top) / Math.max(1, r.height),
        };
      }
    } else {
      this.place = undefined;
      const at = scrollY / (this.secs.about.offsetTop || innerHeight),
        i = this.now ? ORDER.indexOf(this.now) : -9;
      // Favour the current section a little, to avoid flickering back and forth at the boundary
      id = on =
        Math.abs(at - i) < 0.58
          ? ORDER[i]
          : ORDER[Math.min(ORDER.length - 1, Math.max(0, Math.round(at)))];
      // On a device scrolled by finger, the camera follows the finger
      if (touchQ.matches)
        this.onnudge(clamp(at - ORDER.indexOf(id), -0.5, 0.5));
    }
    if (on !== this.stage) {
      this.stage = on;
      this.onstage(on);
    }
    if (id === this.now) return;
    const first = !this.now;
    this.now = id;
    this.came = performance.now();
    // The first time, including when opened with an unknown #, the URL is left alone
    if (!first && location.hash !== (id === "hero" ? "" : `#${id}`))
      history.replaceState(null, "", this.url(id));
    this.onread(id);
  }

  private nudge(q: number) {
    clearTimeout(this.ease);
    this.onnudge(q);
    this.ease = window.setTimeout(() => this.onnudge(0), REST);
  }
  private wheel(e: WheelEvent) {
    // While zoomed in by finger, the gesture moves around within the window. A sideways swipe is
    // the "back" gesture. Neither is taken over
    if (
      this.flow() ||
      e.ctrlKey ||
      e.defaultPrevented ||
      (visualViewport?.scale ?? 1) > 1.01
    )
      return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    const t = performance.now(),
      gap = t - this.last,
      dy =
        e.deltaY *
        (e.deltaMode === 1 ? 36 : e.deltaMode === 2 ? innerHeight : 1),
      size = Math.abs(dy),
      dir = Math.sign(dy);
    // A wheel with small notches advances when rolled twice, in two separate flicks
    if (gap > REST && size >= 3) {
      this.solo = dir === this.dir && gap < 1200 ? this.solo + 1 : 1;
      this.dir = dir;
    } else if (gap < 60) this.solo = 0;
    // Momentum after the finger is lifted does not advance. Once it stops, or the finger flicks
    // hard again, it counts as a new roll of the wheel. Rapid wheel notches advance at a fixed
    // interval
    const burst = size > this.avg * 1.8 + 6;
    if (
      gap > REST ||
      (this.locked &&
        t - this.stepped > 340 &&
        (burst || (size >= 80 && size >= this.avg)))
    ) {
      this.fresh = gap > REST || burst;
      this.heap = 0;
      this.locked = false;
      this.avg = 0;
    }
    this.last = t;
    this.avg += (size - this.avg) * 0.3;
    if (this.locked) return;
    this.heap += dy;
    if (Math.abs(this.heap) < NOTCH && this.solo < 2)
      return this.nudge((this.heap / NOTCH) * 0.5);
    this.solo = 0;
    this.locked = true;
    this.stepped = t;
    this.step(dir, true);
  }
  private key(e: KeyboardEvent) {
    const el = e.target as Element;
    if (this.flow() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey)
      return;
    // Shift with the arrows extends the selected text
    if (e.shiftKey && e.key !== " ") return;
    if (e.key === " " && el.closest?.("button, input, textarea")) return;
    const k = e.key === " " ? (e.shiftKey ? "PageUp" : "PageDown") : e.key;
    const dir =
      k === "ArrowDown" || k === "PageDown"
        ? 1
        : k === "ArrowUp" || k === "PageUp"
          ? -1
          : 0;
    if (dir) {
      // While a key is held down, advance at a pace where each section can be seen. Otherwise it
      // would fly to the end in an instant
      const t = performance.now();
      if (!e.repeat || t - this.stepped > 480) {
        this.stepped = t;
        this.step(dir);
      }
    } else if (k === "Home") void this.jump(ORDER[0], false);
    else if (k === "End") void this.jump(ORDER[ORDER.length - 1], false);
    else return;
    e.preventDefault();
  }
}
