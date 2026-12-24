// Mia the secretary: the face in the small window, the lines, and the list of questions. On a
// narrow screen the lines flow as a conversation placed at the end of each section.
import type { Director } from "../director";
import { type LinaFace, type Line, SCRIPT } from "../lines";
import { ORDER, type ShotId } from "../shots";
import { MiaCam } from "./miacam";
import { phrases } from "./phrase";

const root = document.documentElement;
const nth = <T>(list: readonly T[], n: number) =>
  list[Math.min(n, list.length - 1)];
const flat = (s: string) => s.replaceAll("\n", SCRIPT.wordSpace);
const { names, quote, buttons } = SCRIPT,
  /** The time spent on one character, relative to Japanese */ PACE =
    SCRIPT.pace / 46;
/**
 * The order of the small faces in the pictures attached to the conversation
 * (stills/faces-*.webp)
 */
const ICONS = {
  lina: ["base", "joy", "mukure", "akire", "cry", "hate", "wakaran", "shiro"],
  mia: [
    "base",
    "smug",
    "cat",
    "flat",
    "side",
    "doubt",
    "notice",
    "blank",
    "curious",
    "droop",
    "pout",
    "away",
  ],
};
/**
 * The gap after a line before the other replies (ms). A reply that comes before the line has been
 * read lets the retort overtake the joke
 */
const BEAT = 650;
/** The time it takes to read a reply (ms) */
const read = (s: string) => 1000 + s.length * 110 * PACE;
/** How many times the visitor has come before. From the second visit, start with the next line */
const met = (() => {
  try {
    const n = Number(localStorage.met) || 0;
    localStorage.met = Math.min(n + 1, 99);
    return n;
  } catch {
    return 0; // If storage is refused, always greet them as a first-time visitor
  }
})();
/**
 * The lines with the start of the list shifted to suit the visitor. Mia no longer introduces
 * herself to someone who has been here before
 */
const guide = (id: ShotId) => {
  const l = SCRIPT.guide[id],
    n = met % l.length;
  // The introduction is only for first-time visitors. From the second visit, rotate the rest by
  // the number of visits
  const k = 1 + ((met - 1) % (l.length - 1));
  return !met
    ? l
    : id === "hero"
      ? [...l.slice(k), ...l.slice(1, k), l[0]]
      : [...l.slice(n), ...l.slice(0, n)];
};
/** After one full round, repeat while skipping the first one (the line of surprise) */
export const cycle = <T>(l: readonly T[], n: number) =>
  n < l.length ? l[n] : l[1 + ((n - l.length) % (l.length - 1))];

/**
 * The time at which each character appears when shown one at a time (ms). Pause for breath at
 * punctuation
 */
function pace(chars: readonly string[]) {
  const stops = "。？！.?!";
  let sum = 0;
  const due = chars.map((c, i) => {
    const t = sum;
    if (c === "…") sum += 190;
    else if (stops.includes(c))
      sum += stops.includes(chars[i + 1] ?? "") ? 40 : 320;
    else if ("、,".includes(c)) sum += 130;
    else if (c !== "\n") sum += SCRIPT.pace;
    return t;
  });
  // The spans during which the mouth moves (seconds)
  const spans: [number, number][] = [];
  chars.forEach((c, i) => {
    if ("。？！…、\n「」.?!, ".includes(c)) return;
    const a = due[i] / 1000,
      b = (due[i + 1] ?? sum) / 1000,
      s = spans.at(-1);
    if (s && a - s[1] < 0.02) s[1] = b;
    else spans.push([a, b]);
  });
  return { due, spans, total: sum };
}

export class Guide {
  readonly cam: MiaCam;
  /**
   * When the answer to a question moves to another section. Start talking once the text has been
   * scrolled
   */
  ongo: (id: ShotId) => Promise<void> = async () => {};
  /** Lina's turn to talk in a bubble. false if she cannot say it */ onlina: (
    text: string,
    to: "you" | "mia",
    face?: LinaFace,
  ) => boolean = () => false;
  /**
   * The turn of Mia on the stage to talk in a bubble by her mouth. ms is how long to show it.
   * false if she cannot say it because the face is not visible, there is no room, and so on
   */
  onmia: (text: string, ms: number) => boolean = () => false;
  /** Put away Lina's bubble */ onhush: () => void = () => {};
  /** On a narrow screen, the conversation at the end of a section has appeared */
  onchat: () => void = () => {};
  /** Asked to "stop moving". Returns whether it stopped */ onfreeze: () => boolean =
    () => false;
  /** While Mia is out on the stage, move the face and mouth there */ stage?: Director;
  /** Whether the face on the stage is visible, not hidden behind the text */
  visible: () => boolean = () => true;
  private pane = document.querySelector<HTMLElement>(".mia")!;
  private line = this.pane.querySelector<HTMLElement>(".line")!;
  /** Where Lina's previous line is attached when Mia replies once more */
  private re = this.pane.querySelector<HTMLElement>(".re")!;
  private asks = this.pane.querySelector<HTMLElement>(".asks")!;
  private btn = this.pane.querySelector<HTMLButtonElement>(".ask")!;
  private live = document.querySelector<HTMLElement>("#said")!;
  private here: ShotId = "hero";
  private typing = 0;
  private folding = 0;
  private foldY = 0;
  /** The pending line (said after arriving, or in reply after finishing) and the time to say it */
  private due = 0;
  private dueAt = 0;
  private dueDo = () => {};
  /**
   * Whether what is pending is the first remark on arrival. Even when a touch or turn interrupts,
   * this one is not discarded (discarding it would leave only an empty window)
   */
  private keep = false;
  /** Lina has replied, and Mia's third move is pending */ private answered =
    false;
  /** The wait until the line is finished */ private over = 0;
  private back = 0;
  private moving = 0;
  /** When the current exchange ends, last reply included */ private until = 0;
  /** Lines already said. The same thing is not said twice (except answers to questions) */
  private said = new Set<Line>();
  private asked = new Map<string, number>();
  private touched = 0;
  private out = false;
  private ice = document.createElement("button");

  constructor(
    private flow: () => boolean,
    private calm: () => boolean,
  ) {
    this.cam = new MiaCam(this.pane.querySelector("canvas")!);
    for (const a of SCRIPT.asks) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = a.q;
      this.asks.append(b);
      b.addEventListener("click", () => void this.answer(a));
    }
    // Place it before the last one, "Mii-chan"
    this.ice.type = "button";
    this.asks.insertBefore(this.ice, this.asks.lastElementChild);
    this.ice.addEventListener("click", () =>
      this.say(SCRIPT.freeze[this.onfreeze() ? 0 : 1].a),
    );
    this.freeze(false);
    // Touching Mia in the window. Pressing on the line opens the questions
    this.pane.querySelector(".cam")!.addEventListener("click", () => {
      if (!this.flow())
        this.say(
          this.out ? SCRIPT.away : cycle(SCRIPT.touch.self, this.touched++),
        );
    });
    this.pane.querySelector(".talk")!.addEventListener("click", () => {
      if (this.closed && !this.flow()) this.toggle(true);
    });
    this.btn.addEventListener("click", () =>
      this.toggle(this.closed, !this.closed),
    );
    addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !this.closed) this.toggle(false, true);
    });
    this.asks.addEventListener("keydown", (e) => {
      const list = [...this.asks.querySelectorAll("button")],
        i = list.indexOf(document.activeElement as HTMLButtonElement),
        to = {
          ArrowDown: i + 1,
          ArrowUp: i - 1,
          Home: 0,
          End: list.length - 1,
        }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      list[(to + list.length) % list.length].focus();
    });
    this.pane.addEventListener("focusout", (e) => {
      if (
        !this.closed &&
        e.relatedTarget &&
        !this.pane.contains(e.relatedTarget as Node)
      )
        this.toggle(false);
    });
    addEventListener("pointerdown", (e) => {
      if (!this.closed && !this.pane.contains(e.target as Node))
        this.toggle(false);
    });
    // On a narrow screen, fold the bubble away once the visitor reads on
    addEventListener(
      "scroll",
      () => {
        if (
          this.flow() &&
          this.pane.hasAttribute("data-talk") &&
          Math.abs(scrollY - this.foldY) > 60
        )
          this.fold();
      },
      { passive: true },
    );
    this.remarks();
    this.chats();
  }

  /**
   * Say a word when the visitor's eye rests on a work or video. Not when the page merely moved and
   * brought it under the cursor
   */
  private remarks() {
    let wait = 0,
      on: string | undefined;
    for (const a of document.querySelectorAll<HTMLElement>("[data-note]")) {
      const l = SCRIPT.notes[a.dataset.note!];
      if (!l) continue;
      // A narrow screen has no cursor, so put the same line below the text (.aside in stage.css)
      const under = a.matches(".btn, .logo, .dm a")
        ? null
        : (a.querySelector("dd, .cap, .t") ?? a.querySelector(":scope > span"));
      if (under) {
        const p = document.createElement("small"),
          who = document.createElement("em");
        p.className = "aside";
        who.textContent = names.mia;
        p.append(who, l.text);
        if (under.matches("dd")) under.append(p);
        else (a.matches(".feat") ? a : under).after(p);
        phrases([p]);
      }
      const look = () => {
          // The large screen shows the video of the link pointed at last (tv.ts), so its remark is
          // looked up each time
          const k = a.dataset.note,
            l = k && SCRIPT.notes[k];
          if (on === k || this.flow() || !this.closed) return;
          on = k;
          clearTimeout(wait);
          if (!l) return;
          // If the visitor moves on partway, it does not count as said. One that was finished is
          // shown in full at once the next time the eye rests there
          wait = window.setTimeout(
            () =>
              this.say(l, {
                aloud: false,
                whole: this.said.has(l),
                done: () => this.said.add(l),
              }),
            280,
          );
        },
        leave = () => {
          on = undefined;
          clearTimeout(wait);
        };
      a.addEventListener("pointermove", look);
      a.addEventListener("focus", () => {
        if (a.matches(":focus-visible")) look();
      });
      a.addEventListener("pointerleave", leave);
      a.addEventListener("blur", leave);
    }
  }

  /**
   * For narrow screens, place a conversation at the end of each section. It appears in turn once
   * it comes into view
   */
  private chats() {
    const io = new IntersectionObserver(
      (list) => {
        for (const e of list)
          if (e.isIntersecting) this.unveil(e.target as HTMLElement);
      },
      { rootMargin: "0px 0px -18% 0px" },
    );
    for (const id of ORDER) {
      const l = this.chatted(id),
        box = document.createElement("div"),
        say = (who: "lina" | "mia", text: string, face = "") => {
          const p = document.createElement("p"),
            b = document.createElement("b"),
            i = document.createElement("i"),
            q = document.createElement("span"),
            n = ICONS[who].indexOf(face);
          b.textContent = names[who];
          p.className = who === "mia" ? "m" : "l";
          i.ariaHidden = "true";
          i.style.setProperty("--n", String(Math.max(0, n)));
          q.textContent = text;
          p.append(i, b, q);
          box.append(p);
        };
      box.className = "chat";
      box.id = `chat-${id}`;
      say("mia", l.short ?? l.text, l.face);
      if (l.re) say("lina", l.re, l.reFace);
      if (l.back) say("mia", l.back.text, l.back.face);
      const col = document.querySelector(`#${id} .col`)!;
      col.insertBefore(box, col.querySelector(".foot"));
      phrases(box.querySelectorAll("span"));
      io.observe(box);
    }
  }
  /** Show the conversation at the end of a section and have Mia in the window speak */
  private unveil(box: HTMLElement) {
    if (box.hasAttribute("data-seen")) return;
    box.setAttribute("data-seen", "");
    if (!this.flow()) return;
    this.onchat();
    const l = this.chatted(box.id.slice(5) as ShotId);
    this.cam.face(l.face);
    this.cam.talk(pace([...(l.short ?? l.text)]).spans);
  }

  /**
   * The conversation placed at the end of a section on a narrow screen. The first one for Mia's
   * section is said on the stage by Mia on arrival, so the next one is placed
   */
  private chatted(id: ShotId) {
    return guide(id)[id === "mia" ? 1 : 0];
  }

  private later(run: () => void, ms: number, keep = false) {
    this.drop();
    this.dueDo = run;
    this.keep = keep;
    this.dueAt = performance.now() + ms;
    this.due = window.setTimeout(run, ms);
  }
  private drop() {
    clearTimeout(this.due);
    this.dueAt = 0;
  }
  /**
   * An action such as a touch, a turn or a party trick came in during an exchange. The rest is not
   * said, because otherwise only the third move would come out later
   */
  cut() {
    if (this.busy && !this.keep) this.drop();
    this.until = 0;
    this.answered = false;
  }
  /**
   * Lina has been touched and replies (for ms). If she has not yet answered Mia's line, the answer
   * is postponed until after this. If she already has, the rest is dropped
   */
  defer(ms: number) {
    if (this.answered) this.cut();
    const now = performance.now(),
      left = this.dueAt - now;
    if (left > 0 && left < ms) this.later(this.dueDo, ms, this.keep);
    this.until = Math.max(this.until, now + ms);
  }
  /** Whether an exchange is in progress. Do not cut in with talking to oneself or a party trick */
  get busy() {
    return performance.now() < this.until;
  }
  get closed() {
    return this.asks.hasAttribute("hidden");
  }
  /** Change the wording of the request according to whether motion is stopped */
  freeze(on: boolean) {
    this.ice.textContent = SCRIPT.freeze[on ? 1 : 0].q;
  }

  /**
   * Lines with aloud set to false are not passed to the screen reader (such as talking to herself
   * while the visitor is only looking). With whole, the full text appears at once instead of one
   * character at a time. done is called when the line is finished without being interrupted. after
   * is Lina's preceding line
   */
  say(
    l: Line,
    {
      aloud = true,
      whole = false,
      done,
      after = "",
    }: {
      aloud?: boolean;
      whole?: boolean;
      done?: () => void;
      after?: string;
    } = {},
  ) {
    // In a narrow window, use the shorter wording
    const tight =
        this.flow() ||
        this.line.clientWidth <
          21 * parseFloat(getComputedStyle(this.line).fontSize),
      word = (live: boolean) =>
        ((live ? this.flow() || this.here === "contact" : tight) && l.short) ||
        l.text,
      long = (s: string) =>
        pace([...s]).total + 1300 + [...s].length * 55 * PACE,
      /**
       * She is out on the stage, so she talks in a bubble by her mouth (the window, which is some
       * way off, holds only a note). If she cannot speak there, she talks in the window
       */
      live = this.onstage && this.onmia(word(true), long(word(true))),
      text = word(live),
      chars = [...text],
      { due, spans, total } = pace(chars);
    this.drop();
    clearTimeout(this.over);
    this.appear();
    this.re.textContent = after && !live ? quote(names.lina, flat(after)) : "";
    this.cam.face(l.face);
    if (done)
      this.over = window.setTimeout(done, this.calm() || whole ? 0 : total);
    if (live) {
      const stay = long(text);
      if (l.face !== "base")
        void this.stage!.react("mia", l.face, stay / 1000 - 0.3, false);
      if (!this.calm()) this.stage!.mouth.mia.say(spans);
    }
    if (aloud)
      this.live.textContent = [
        quote(names.mia, flat(l.text)),
        l.re && quote(names.lina, flat(l.re)),
        l.back && quote(names.mia, flat(l.back.text)),
      ]
        .filter(Boolean)
        .join("　");
    cancelAnimationFrame(this.typing);
    // On a narrow screen it is a bubble, so fold it around when it has been read
    this.pane.toggleAttribute("data-talk", !live);
    this.foldY = scrollY;
    clearTimeout(this.folding);
    this.folding = window.setTimeout(
      () => this.fold(),
      total + 1600 + chars.length * 70 * PACE,
    );
    const re = l.re,
      then = l.back;
    this.until =
      performance.now() +
      total +
      (re && !this.flow()
        ? BEAT + read(re) + (then ? pace([...then.text]).total + 1800 : 1500)
        : 1500);
    if (re && !this.flow()) {
      const id = this.here;
      this.later(
        () => {
          if (this.here !== id || !this.closed) return;
          // If it could not be said, treat the rest of the exchange as never having happened
          if (!this.onlina(re, "mia", l.reFace) || !then) return;
          // The one who was replied to answers with one more remark
          this.answered = true;
          this.later(() => {
            this.answered = false;
            if (this.here === id && this.closed)
              this.say(then, { aloud: false, after: re });
          }, read(re));
        },
        (this.calm() ? 1400 : total) + BEAT,
      );
    }
    this.line.classList.toggle("note", live);
    if (live) {
      this.line.textContent = SCRIPT.note;
      return;
    }
    if (this.calm() || whole) {
      this.line.textContent = text;
      return;
    }
    this.cam.talk(spans);
    // Place the full text first and hide the part not yet shown. The line wrapping does not change
    // as it appears
    const shown = document.createElement("span"),
      rest = document.createElement("span"),
      t0 = performance.now();
    rest.style.visibility = "hidden";
    this.line.replaceChildren(shown, rest);
    let at = -1;
    const step = (t: number) => {
      let n = Math.max(0, at);
      while (n < due.length && due[n] <= t - t0) n++;
      if (n !== at) {
        at = n;
        shown.textContent = chars.slice(0, n).join("");
        rest.textContent = chars.slice(n).join("");
      }
      if (n < chars.length) this.typing = requestAnimationFrame(step);
    };
    step(t0);
  }
  private fold() {
    if (this.closed) this.pane.removeAttribute("data-talk");
  }

  /** Open the window */
  private appear() {
    this.settle();
    root.classList.remove("mute");
  }
  /** Put the window on the side of the current section's text */
  private settle() {
    clearTimeout(this.moving);
    const { side } = document.getElementById(this.here)!.dataset;
    this.pane.dataset.side = side;
    this.pane.dataset.shot = this.here;
  }

  /**
   * Whether she can talk as Mia on the stage. On a narrow screen, once the visitor has read on and
   * the stage is hidden, she talks in the window
   */
  private get onstage() {
    return this.out && !!this.stage && (!this.flow() || this.visible());
  }
  /**
   * Sit in the window or leave the seat. On a narrow screen, while the face on the stage is hidden
   * behind the text, she is back in the window
   */
  seat() {
    const away = this.out && (!this.flow() || !this.stage?.dim);
    this.pane.classList.toggle("away", away);
    if (this.flow()) this.cam.away = away ? 1 : 0;
  }

  /** A section has been reached. In sections where Mia is on the stage, the window is vacated */
  arrive(id: ShotId, quiet: boolean) {
    const was = this.out,
      from = this.here;
    this.here = id;
    if (!this.closed) this.toggle(false);
    this.out = id === "mia" || id === "contact";
    this.seat();
    // When returning from the stage, she sits in the window after the figure over there is gone
    // from view. Sitting down first would look like there were two of her
    clearTimeout(this.back);
    if (this.out) this.cam.away = 1;
    else
      this.back = window.setTimeout(
        () => (this.cam.away = 0),
        was && !this.calm() ? 550 : 0,
      );
    if (this.flow()) this.seat();
    // Keep the window closed while the camera moves, and shift it to the other side while it is
    // unseen
    if (!this.flow()) {
      this.pane.removeAttribute("data-talk");
      root.classList.add("mute");
      clearTimeout(this.moving);
      this.moving = window.setTimeout(() => this.settle(), 120);
    }
    // A line during which the visitor went on to the next section does not count as finished
    clearTimeout(this.over);
    if (quiet) return this.landed(id, () => this.appear());
    this.drop();
    if (this.flow()) {
      // On a narrow screen the conversation is at the end of the section. On arrival, only show
      // the face of a smiling reply ahead (puzzling tearful or troubled faces are kept for the
      // conversation).
      // In Mia's section, Mia on the stage says a word
      const { reFace: face } = guide(id)[0],
        hi = id === "mia" ? guide(id)[0] : undefined;
      this.landed(id, () => {
        this.later(
          () => {
            if (this.here !== id || !this.flow() || !this.visible()) return;
            if (hi && !this.said.has(hi)) {
              this.said.add(hi);
              this.say(hi, { aloud: false });
            } else if (face === "joy")
              void this.stage?.react("lina", face, 2.6, false);
          },
          1200,
          true,
        );
      });
      return;
    }
    // Put away the previous section's line, and start talking after the camera arrives
    cancelAnimationFrame(this.typing);
    this.re.textContent = "";
    this.line.classList.toggle("note", this.out);
    this.line.textContent = this.out ? SCRIPT.note : "";
    const fits = guide(id).filter(
        (l) => !l.from || (from !== id && l.from.includes(from)),
      ),
      l = fits.find((l) => !this.said.has(l));
    this.landed(id, () => {
      if (!l) {
        // Everything has been said. Just leave the last thing said in the window
        if (!this.out)
          this.line.textContent =
            SCRIPT.guide[id].findLast((l) => this.said.has(l))?.text ?? "";
        return this.appear();
      }
      const first = !this.said.size,
        // Count it as said only once it has started. If the visitor goes to the next section while
        // it is pending, it is said on their return
        speak = () => {
          // If a turn or a party trick is under way, wait for it to stop
          if (this.stage && !["idle", "loading"].includes(this.stage.phase))
            return this.later(speak, 200, true);
          this.said.add(l);
          this.say(l);
        };
      if (id !== "hero" || !first) {
        // After a pause about long enough to look over the heading
        this.appear();
        this.later(speak, 600, true);
        return;
      }
      // Only the first time, Lina calls out first. After the bubble disappears and Mia's window
      // appears, Mia starts talking
      this.onlina(SCRIPT.hello[met ? 1 : 0], "you");
      this.later(
        () => {
          this.onhush();
          this.appear();
          this.later(speak, 340, true);
        },
        1250,
        true,
      );
    });
  }
  /** The first words on a narrow screen. Lina calls out in a bubble beside her face */
  hail() {
    this.landed("hero", () => {
      if (!this.flow() || this.here !== "hero") return;
      this.onlina(SCRIPT.hello[met ? 1 : 0], "you");
      // Mia then introduces herself. The conversation overlaps the bottom edge of the window,
      // which also serves as a sign that there is more below
      window.setTimeout(() => {
        const box = document.querySelector<HTMLElement>("#chat-hero")!;
        if (this.flow() && box.getBoundingClientRect().top < innerHeight - 40)
          this.unveil(box);
      }, 2100);
    });
  }
  private landed(id: ShotId, then: () => void) {
    const t0 = performance.now(),
      look = () => {
        const s = this.stage,
          t = performance.now() - t0,
          // Even with reduced motion, wait until the picture has arrived and been swapped in
          ok = s ? s.phase === "idle" && s.shot === id : t > 350;
        if (this.here !== id) return;
        if (ok || t > 5000) then();
        else this.later(look, 40, true);
      };
    // Waits from here on are not a continuation of the previous exchange (cut does not cancel
    // them)
    this.until = 0;
    this.later(look, 40, true);
  }

  /**
   * Talking to herself when untouched for a while. Falls silent when there is nothing left to say
   */
  mutter() {
    if (!this.closed || this.flow()) return;
    const h = new Date().getHours(),
      keys = matchMedia("(hover: hover) and (pointer: fine)").matches,
      l = (h >= 1 && h < 5 ? [SCRIPT.late, ...SCRIPT.idle] : SCRIPT.idle).find(
        (l) =>
          !this.said.has(l) && !l.not?.includes(this.here) && (keys || !l.pc),
      );
    if (!l) return;
    this.said.add(l);
    this.say(l, { aloud: false });
  }

  /** Open the list of questions from the button in the text */
  ask() {
    this.toggle(true);
  }
  private toggle(on: boolean, back = false) {
    this.asks.hidden = !on;
    this.pane.toggleAttribute("data-open", on);
    this.btn.setAttribute("aria-expanded", String(on));
    this.label();
    if (on) {
      this.say(SCRIPT.open, { aloud: false });
      this.asks.querySelector("button")!.focus({ preventScroll: true });
    } else {
      // The bubble was not folded while the list was shown; fold it after a little while
      clearTimeout(this.folding);
      this.folding = window.setTimeout(() => this.fold(), 1800);
      // In Mia's section, closing folds the window and the button disappears too. Return focus to
      // the button in the text
      if (back)
        (this.btn.offsetParent
          ? this.btn
          : document.querySelector<HTMLElement>("[data-ask]")!
        ).focus({ preventScroll: true });
    }
  }
  /**
   * The text of the window's button. On a narrow screen the window may be folded and the face not
   * visible, so it also says who is being asked
   */
  label() {
    this.btn.textContent = !this.closed
      ? buttons.close
      : this.flow()
        ? buttons.askMia
        : buttons.ask;
  }
  private async answer(a: (typeof SCRIPT.asks)[number]) {
    const n = this.asked.get(a.q) ?? 0,
      say = () => this.say(nth(a.a, n));
    this.asked.set(a.q, n + 1);
    if (!a.go) return say();
    this.toggle(false);
    await this.ongo(a.go);
    // In a section where Mia comes onto the stage, talk after she is out
    if (this.out) this.landed(a.go, say);
    else say();
  }
}
