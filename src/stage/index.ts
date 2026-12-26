import { Director, FLY, type Plate } from "./director";
import { COMMANDS, type Command, SCRIPT, WORDS } from "./lines";
import { ORDER, SHOTS, type ShotId } from "./shots";
import { Guide } from "./ui/guide";
import { Pager } from "./ui/pager";
import { phrases } from "./ui/phrase";
import { Prompt } from "./ui/prompt";
import { Touch } from "./ui/touch";
import { tv } from "./ui/tv";

const $ = <T extends Element>(s: string, r: ParentNode = document) =>
  r.querySelector<T>(s)!;
const root = document.documentElement,
  body = document.body;
const secs = Object.fromEntries(
  ORDER.map((id) => [id, $<HTMLElement>(`#${id}`)]),
) as Record<ShotId, HTMLElement>;
const head = (id: ShotId) => $<HTMLElement>("h1, h2", secs[id]);
/** The command shown in the heading of the section */
const command = (id: ShotId) =>
  secs[id].querySelector("code, .cmd")?.textContent ?? "cd ~";
const stage = $<HTMLCanvasElement>("#stage"),
  hud = $<HTMLElement>(".hud");
const tabs = [...document.querySelectorAll<HTMLAnchorElement>(".tabs a")];
const flowQ = matchMedia(
    "(max-width: 56.25em), (max-aspect-ratio: 1/1), (max-height: 36em)",
  ),
  sideQ = matchMedia(
    "(min-width: 40em) and (max-height: 36em) and (min-aspect-ratio: 1/1)",
  ),
  calmQ = matchMedia("(prefers-reduced-motion: reduce)");
/** On a narrow screen the content simply flows */
const flow = () => flowQ.matches;
/** Whether the button that stops the motion has stopped it */
let paused = false;
const calm = () => calmQ.matches || paused;
let d: Director | undefined,
  touch: Touch | undefined,
  /** Whether the curtain has gone up on the stage */ open = false,
  quiet = false,
  arrivedAt = performance.now();

const guide = new Guide(flow, calm),
  pager = new Pager(secs, flow);

// --- Sections

let flight = 0,
  landing = 0,
  /** The scroll position when the text started to be held back */ flownAt = 0;
/** Show the text that was being held back */
function unveil() {
  clearTimeout(flight);
  if (!root.classList.contains("flying")) return;
  root.classList.remove("flying");
  if (!flow()) return;
  root.classList.add("landed");
  clearTimeout(landing);
  landing = window.setTimeout(() => root.classList.remove("landed"), 1100);
}
pager.onjump = (id) => d?.leap(id);
pager.onread = (id) => {
  for (const k of ORDER) secs[k].toggleAttribute("data-on", k === id);
  // Video images are loaded only once a nearby section is reached. On a wide screen the sections
  // lie on top of each other, so an image is judged to have entered the screen only just before
  // arrival; have them loaded from now
  if (id === "blog" || id === "watch" || id === "mia") {
    root.classList.add("near-watch");
    if (!flow())
      for (const m of secs.watch.querySelectorAll("img")) m.loading = "eager";
  }
  if (id !== "hero") root.classList.add("moved");
  for (const t of tabs)
    if (t.hash === `#${id}`) {
      t.setAttribute("aria-current", "true");
      // When enlarged text makes the menu overflow, scroll the selected item into view
      const box = t.parentElement!;
      if (box.scrollWidth > box.clientWidth)
        box.scrollLeft = t.offsetLeft - (box.clientWidth - t.offsetWidth) / 2;
    } else t.removeAttribute("aria-current");
  arrivedAt = performance.now();
  touch?.hush();
  // Bring focus left in a hidden section, or in the menu, to the top of the new section
  const el = document.activeElement;
  if (
    !flow() &&
    el &&
    !secs[id].contains(el) &&
    (el.closest("section, .mia") ||
      (keyed && el.closest(".tabs, .logo, .skip")))
  )
    head(id).focus({ preventScroll: true });
  if (!open) return;
  // While the camera is flying, the text is not shown yet; it appears shortly before arrival.
  // While waiting on the still picture there is no flight, so nothing is held back
  // On a narrow screen the text always appears at once. Only a jump to the contact section from
  // the menu holds it back, so that the feet of Lina walking in can be seen
  const wait =
    !calm() &&
    !!d &&
    d.phase !== "loading" &&
    (!flow() || (pager.leaping && id === "contact"));
  root.classList.remove("landed");
  root.classList.toggle("flying", wait);
  clearTimeout(flight);
  flownAt = scrollY;
  if (wait) flight = window.setTimeout(unveil, 2500);
  prompt.echo(command(id));
  guide.arrive(id, quiet);
  quiet = false;
};
pager.onstage = (id) => {
  const { side } = secs[id].dataset;
  if (side !== body.dataset.side) {
    // Move the gauges to the other side while they are hidden
    hud.classList.add("swap");
    setTimeout(() => (hud.dataset.side = side), 110);
    setTimeout(() => hud.classList.remove("swap"), 380);
  }
  body.dataset.side = side;
  body.dataset.shot = id;
  stage.ariaLabel = secs[id].dataset.alt!;
  d?.go(id);
};
// Chosen with the keyboard, the section is also where the focus goes on from
pager.onpick = (id) => head(id).focus({ preventScroll: true });
pager.onnudge = (q) => {
  if (d) d.scroll = q;
};
guide.ongo = async (id) => {
  quiet = id !== pager.now;
  if (quiet) await pager.jump(id);
  head(id).focus({ preventScroll: true });
};
/** Whether the last input was from the keyboard */
let keyed = false;
addEventListener("keydown", () => (keyed = true), { capture: true });
addEventListener("pointerdown", () => (keyed = false), { capture: true });
$<HTMLAnchorElement>(".skip").addEventListener("click", (e) => {
  e.preventDefault();
  head(pager.now ?? "hero").focus({ preventScroll: !flow() });
});
guide.onadvise = tv($(".tv"));
phrases(
  document.querySelectorAll(
    ".lead, .tv .t, .posts strong, .posts span:not(.sr-only), .skills span, .spec dd, .more span, .dm",
  ),
);

// --- Commands typed at the logo

/** How many unknown commands have been typed */
let missed = 0;
const run = (c?: Command) => {
  if (c) missed = 0;
  const l = c
    ? (c.say ?? (c.go === pager.now ? SCRIPT.here : undefined))
    : SCRIPT.unknown[missed++];
  if (c?.go && c.go !== pager.now) {
    quiet = !!l;
    void pager.jump(c.go);
  }
  if (l) guide.say(l);
  if (c?.open) window.open(c.open, "_blank", "noopener");
};
const prompt = new Prompt(
  $<HTMLElement>(".prompt"),
  COMMANDS,
  WORDS,
  run,
  () => !flow(),
);
// Anyone trying to scroll past the contact section is taken back to the start with cd ~
pager.onend = () => run(COMMANDS.find((c) => c.match.test("cd ~")));

// --- Where the name floats on the stage: laid exactly over the picture of the letterforms placed
// in the heading

/**
 * The letterform pictures (src/assets/name-logo/name-*.svg): overall height, font size, and distance
 * from the top edge to the baseline
 */
const SVG = { h: 206, em: 205, base: 190 };
function plates() {
  if (!d) return;
  const on =
      !flow() &&
      root.classList.contains("live") &&
      !root.classList.contains("nogl") &&
      d.lettered,
    small = root.classList.contains("poster");
  root.classList.toggle("plated", on);
  // Over the still picture the name is made smaller. What goes on the stage is the usual size
  if (small) root.classList.remove("poster");
  for (const id of ORDER) {
    const el = SHOTS[id].title && secs[id].querySelector<HTMLElement>(".name");
    if (!el || !on) {
      delete d.plates[id];
      continue;
    }
    // Subtract the amount it has been moved to follow the camera
    const r = $("img, svg", el).getBoundingClientRect(),
      [dx, dy] = swayed?.el.contains(el) ? swayed.px : [0, 0],
      top = r.top - dy,
      k = r.height / SVG.h,
      p: Plate = {
        x: ((r.left - dx) / innerWidth) * 2 - 1,
        y: 1 - ((top + SVG.base * k) / innerHeight) * 2,
        size: ((SVG.em * k) / innerHeight) * 2,
      };
    d.plates[id] = p;
  }
  if (small) root.classList.add("poster");
}

let swap = 0;
/**
 * Show or withdraw the still picture. When withdrawing it, the stage is brought up on top while
 * the picture stays, and the name that was made smaller is handed over to the large name on the
 * stage
 */
function poster(on: boolean) {
  clearTimeout(swap);
  root.classList.remove("swap");
  if (on) return void root.classList.add("poster");
  if (!root.classList.contains("poster")) return plates();
  root.classList.add("swap");
  d?.write();
  plates();
  swap = window.setTimeout(() => root.classList.remove("poster", "swap"), 240);
}

// --- Every frame

let tick = 0,
  /** When Mia last talked to herself */ muttered = 0;
function frame(x: Director) {
  const t = performance.now();
  guide.cam.calm = x.calm;
  if (x.frozen) guide.cam.hold(t / 1000);
  else guide.cam.frame(t / 1000);
  sway(x.sway);
  if (root.classList.contains("flying") && pager.now && x.near(pager.now))
    unveil();
  if (++tick % 3 || !touch) return;
  touch.frame();
  const id = pager.now;
  if (document.visibilityState !== "visible" || !id || !open) return;
  const still = t - touch.at,
    here = t - arrivedAt;
  x.lazy = still > 25000;
  // On a narrow screen, only while the person is visible
  if (!touch.seen) return;
  // Do not move the time of the last touch (touch.at). Moving it would also erase the mark of
  // being left alone (lazy)
  if (
    still > 26000 &&
    here > 6000 &&
    t - muttered > 20000 &&
    !touch.speaking &&
    !guide.busy
  ) {
    muttered = t;
    guide.mutter();
  }
}
// Someone coming back from another tab is not treated as having been idle
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  touch?.wake();
  arrivedAt = performance.now();
});

// --- The button that stops the motion

const pause = $<HTMLButtonElement>(".pause"),
  logo = $<HTMLImageElement>(".logo .full img");
function freeze() {
  paused = !paused;
  pause.ariaLabel = (paused ? pause.dataset.resume : pause.dataset.pause)!;
  root.classList.toggle("paused", paused);
  // The cursor of the logo blinks inside the image. Swap the whole picture for one that does not
  // blink
  logo.src = (paused ? logo.dataset.still : logo.dataset.blink)!;
  guide.freeze(paused);
  if (d) {
    d.calm = calm();
    d.freeze(paused);
  }
  return paused;
}
pause.addEventListener("click", freeze);
$(".orbit").addEventListener("click", () => {
  touch?.hush();
  void d?.whirl(1);
});
$("[data-ask]").addEventListener("click", () => guide.ask());
guide.onfreeze = freeze;

// --- When jumping to a distant section, cover the window with two bands. Once it is covered, a
// function that lets the bands pass out is returned

const wipe = $<HTMLElement>(".wipe"),
  [lead, slab] = [...wipe.children] as HTMLElement[];
async function sweep(to: ShotId, dir: number) {
  const label = (to: ShotId) => {
    $("b", wipe).textContent = command(to);
    wipe.dataset.to = to;
  };
  label(to);
  const at = (x: number) => ({
      transform: `translate3d(${x * dir}%, 0, 0) skewX(-11.65deg)`,
    }),
    go = (
      el: HTMLElement,
      a: number,
      b: number,
      duration: number,
      delay: number,
      easing: string,
    ) =>
      el.animate([at(a), at(b)], { duration, delay, easing, fill: "both" })
        .finished;
  void go(lead, -112, 0, 200, 0, "cubic-bezier(.5, 0, .3, 1)");
  await go(slab, -112, 0, 200, 60, "cubic-bezier(.5, 0, .3, 1)");
  const since = performance.now();
  return {
    label,
    open: () => {
      // If this is too fast, the covering goes unnoticed and it looks like a break
      const left = Math.max(0, 110 - (performance.now() - since));
      void go(slab, 0, 112, 300, left, "cubic-bezier(.6, 0, .25, 1)");
      void go(lead, 0, 112, 300, left + 60, "cubic-bezier(.6, 0, .25, 1)");
      return left;
    },
  };
}
/**
 * For a long jump on a flowing screen: cover first, then scroll the text. If the stage does not
 * use this curtain, it is opened here
 */
let early: Awaited<ReturnType<typeof sweep>> | undefined;
pager.onleap = (id, dir, go) => {
  if (!d || calm() || !open || !root.classList.contains("live")) return false;
  void sweep(id, dir).then((veil) => {
    early = veil;
    go();
    setTimeout(() => {
      if (early !== veil) return;
      early = undefined;
      veil.open();
    }, 620);
  });
  return true;
};
const bar = () =>
  root.style.setProperty("--bar", `${innerWidth - root.clientWidth}px`);

/**
 * The slant of the blade that cuts out the letters. It is matched to the height of the element so
 * that the angle equals that of the slash in the logo (.in in css/sections.css)
 */
const lean = () => {
  // Measure everything before writing. Alternating would cause a reflow after every write
  const list = [...document.querySelectorAll<HTMLElement>(".in")].map(
    (el) => [el, el.offsetHeight] as const,
  );
  // The blade reaches from 30% above the element to 100% below it
  for (const [el, h] of list)
    el.style.setProperty("--lean", `${Math.round(h * 2.3 * 0.206)}px`);
};

/**
 * On a wide window the list of posts stands still above Mia's window, so only as many posts are
 * listed as fit there. The others are on the page of all posts, which is linked under the list
 */
const fitPosts = () => {
  const rows = [...secs.blog.querySelectorAll<HTMLElement>(".posts li")],
    pin = $(".pin", secs.blog),
    links = $(".more", secs.blog);
  for (const row of rows) row.hidden = false;
  if (flow()) return;
  const limit =
    pin.getBoundingClientRect().bottom -
    Number.parseFloat(getComputedStyle(pin).paddingBottom);
  for (const row of rows.slice(1).reverse()) {
    if (links.getBoundingClientRect().bottom <= limit) return;
    row.hidden = true;
  }
};

// --- The text is also moved slightly with the camera, as if it were on the same plate as the
// large name

const pane = $<HTMLElement>(".mia");
let swayed:
  | { el: HTMLElement; at: string; px: readonly [number, number] }
  | undefined;
function sway([x, y]: readonly [number, number]) {
  const el = cols[ORDER.indexOf(pager.now ?? "hero")],
    k = devicePixelRatio || 1,
    // Move in step with the pixels of the screen. At a fractional position the letters blur
    px = flow()
      ? ([0, 0] as const)
      : ([Math.round(x * k) / k, Math.round(y * k) / k] as const),
    at = px[0] || px[1] ? `${px[0]}px ${px[1]}px` : "";
  if (swayed?.el === el && swayed.at === at) return;
  if (swayed && swayed.el !== el) swayed.el.style.translate = "";
  el.style.translate = pane.style.translate = at;
  swayed = { el, at, px };
}

// --- On a narrow screen, how far the text covers

const cols = ORDER.map((id) => $<HTMLElement>(".col", secs[id])),
  ink = document.createRange();
let wasY = 0;
function cover() {
  if (Math.abs(scrollY - wasY) > 6) {
    // Someone taken to a section by a link starts reading there, whichever way the page went
    root.classList.toggle(
      "down",
      scrollY > wasY || performance.now() - pager.led < 1500,
    );
    wasY = scrollY;
  }
  // Anyone who starts scrolling while waiting gets the text at once
  if (flow() && Math.abs(scrollY - flownAt) > 12) unveil();
  const w = innerWidth,
    h = innerHeight,
    r = pager.now && $(".col", secs[pager.now]).getBoundingClientRect();
  // Whether the place where the person is stands hidden behind the text. The floor and wall that
  // extend below barely move
  if (d) {
    const over = !!r && flow() && !sideQ.matches;
    d.covered = over && r.top < h * 0.1 && r.bottom > h * 0.9;
    // The buttons over the person (from 56px to 96px) give way to any text that reaches them, also
    // to the end of the section before
    root.classList.toggle(
      "reading",
      over &&
        cols.some((c) => {
          const at = c.getBoundingClientRect();
          return at.top < 96 && at.bottom > 56;
        }),
    );
    d.veil = over ? [r.top, r.bottom] : [Infinity, Infinity];
  }
  guide.seat();
  // Whether any text overlaps Mia's window at the bottom right (at its size before folding)
  const rem = parseFloat(getComputedStyle(root).fontSize),
    under = (r: DOMRect) =>
      r.width > 0 &&
      r.bottom > h - 7.25 * rem &&
      r.top < h &&
      r.right > w - 5.25 * rem,
    // Also have the face in the window duck while Mia's face attached to the conversation is
    // visible, since the same face would otherwise appear twice
    chat =
      pager.now &&
      $(`#chat-${pager.now}[data-seen] .m i`)?.getBoundingClientRect();
  root.classList.toggle(
    "tight",
    (flow() && !!chat && chat.top < h - 12 && chat.bottom > h * 0.4) ||
      (flow() &&
        cols.some(
          (c) =>
            under(c.getBoundingClientRect()) &&
            [...c.children].some((el) => {
              ink.selectNodeContents(el);
              return under(ink.getBoundingClientRect());
            }),
        )),
  );
}
guide.onchat = cover;

// --- Startup

/**
 * The opening. The loading mark is enlarged to the size of Lina's head and shown only while the
 * lights are off. The mark and the face of Lina alternate a few times
 */
function dawn(x: Director) {
  const img = $<HTMLElement>(".boot img");
  let up = false;
  root.classList.add("dawn");
  x.onlamp = (lit) => {
    if (!up) {
      up = true;
      const r = img.getBoundingClientRect(),
        { x: cx, y: cy, size } = x.dawnAt;
      Object.assign(img.style, {
        position: "fixed",
        left: `${cx - size / 2}px`,
        top: `${cy - size / 2}px`,
        width: `${size}px`,
        height: `${size}px`,
      });
      img.animate(
        [
          {
            transform: `translate(${r.x + r.width / 2 - cx}px, ${r.y + r.height / 2 - cy}px) scale(${r.width / size})`,
          },
          { transform: "none" },
        ],
        { duration: FLY * 1000, easing: "cubic-bezier(.65, 0, .1, 1)" },
      );
    }
    img.style.visibility = lit ? "hidden" : "visible";
    if (x.dawned) {
      x.onlamp = () => {};
      // Remove it at once, so that the background colour, still fading out, does not lie over the
      // fully lit stage
      $<HTMLElement>(".boot").style.transition = "none";
      root.classList.remove("dawn");
    }
  };
}

/**
 * Wait for a typeface to arrive. Typeface names are assigned at build time, so read them from the
 * style variables
 */
const face = (weight: number, variable: string) => {
  const [family] = getComputedStyle(root).getPropertyValue(variable).split(",");
  return family
    ? document.fonts.load(`${weight} 20px ${family}`)
    : Promise.resolve([]);
};
/** If opened in a background tab, wait until the visitor comes to look */
const seen = () =>
  new Promise<void>((r) => {
    if (document.hidden)
      document.addEventListener("visibilitychange", () => r(), { once: true });
    else r();
  });
/** The curtain is up. From here Mia starts talking */
async function begin() {
  await seen();
  if (flow()) root.classList.remove("mute");
  guide.label();
  // The text size is now settled, so measure again
  cover();
  lean();
  open = true;
  arrivedAt = performance.now();
  touch?.wake();
  guide.arrive(pager.now ?? "hero", false);
  // When starting from another section, leave it to the remark made on arrival (calling both in a
  // row would cancel that one)
  if (flow() && (pager.now ?? "hero") === "hero") guide.hail();
}

async function boot() {
  root.classList.add("js", "alive");
  /**
   * The script came late, and the still picture and text are already shown (boot.ts). Do not
   * play the opening film; switch to the moving picture as soon as everything is ready
   */
  const behind = root.classList.contains("poster");
  bar();
  fitPosts();
  addEventListener("resize", fitPosts);
  // The lines break elsewhere once the fonts are there
  void document.fonts.ready.then(fitPosts);
  // Opening with something like ?still=blog starts from the state of having stopped at that
  // section (for testing and for shooting the still pictures)
  const ask = import.meta.env.DEV
      ? ORDER.find(
          (id) => id === new URLSearchParams(location.search).get("still"),
        )
      : undefined,
    asked = ask ?? pager.fromHash();
  if (asked) void pager.jump(asked, false);
  else pager.sync();
  pager.listen();
  const first = asked ?? pager.now!,
    still = calm() || first !== "hero";
  if (still) root.classList.remove("opening");
  try {
    d = new Director(stage);
  } catch {
    root.classList.remove("opening");
    root.classList.add("nogl", "ready");
    void begin();
    return;
  }
  const x = d;
  if (import.meta.env.DEV) Object.assign(window, { __d: x });
  x.calm = calm();
  calmQ.addEventListener("change", () => {
    x.calm = calm();
    x.freeze(paused);
  });
  x.side = () => !flow() || sideQ.matches;
  x.onframe = frame;
  // On a narrow screen, even while the text is being read (the stage is drawn only five times a
  // second), Mia in the window stays visible and talks
  let turn = false;
  x.onskip = () => {
    turn = !turn;
    if (
      turn &&
      !x.frozen &&
      !guide.cam.away &&
      !root.classList.contains("tight")
    )
      guide.cam.frame(performance.now() / 1000);
  };
  x.oncut = async (to, dir) => {
    const veil = early;
    early = undefined;
    return veil ?? sweep(to, dir);
  };
  x.onwait = (on) => {
    root.classList.toggle("busy", on);
    // If it turns out assets must be waited for, show the text first without waiting for the
    // camera to arrive
    if (on) unveil();
  };
  x.flowing = flow;
  x.column = (id) => {
    const el = $<HTMLElement>(".col", secs[id]);
    return el.offsetLeft + parseFloat(getComputedStyle(el).paddingLeft);
  };
  x.onplain = () => root.classList.add("plain");
  x.onmiss = (id) => poster(!!id);
  x.onletters = plates;
  // Give back everything that the stage had taken over: the names, and the text it held back
  x.onfail = () => {
    clearTimeout(swap);
    root.classList.remove(
      ...["plated", "poster", "swap", "dawn", "opening"],
      ...["busy", "flying", "turning"],
    );
    root.classList.add("nogl", "ready");
  };
  x.sink = (id) =>
    flow()
      ? Math.max(0, secs[id].getBoundingClientRect().top / innerHeight)
      : 0;
  if (typeof VideoDecoder === "undefined") x.onplain();
  guide.stage = x;
  touch = new Touch(x, guide, stage, flow);
  if (import.meta.env.DEV) Object.assign(window, { __t: touch, __g: guide });
  addEventListener("resize", () => {
    bar();
    lean();
    plates();
  });
  flowQ.addEventListener("change", () => {
    root.classList.remove("mute");
    guide.label();
    plates();
    // When the screen changes to one section at a time, do not leave the window empty; have Mia
    // talk about the current section
    if (open && !flow() && pager.now) guide.arrive(pager.now, false);
  });
  addEventListener("online", () => void x.mend());
  addEventListener("scroll", cover, { passive: true });
  addEventListener("resize", cover);
  cover();

  const need = [
    face(900, "--font-stage"),
    face(800, "--font-mono-latin"),
    x.rigOf(still ? first : "hero").load(true),
    ...(still ? [] : [x.clipOf("intro", "hero").load(true)]),
  ];
  let n = 0;
  const step = () =>
      $<HTMLElement>(".boot").style.setProperty(
        "--v",
        String(++n / need.length),
      ),
    all = Promise.all(need.map((p) => Promise.resolve(p).then(step)));
  all.catch(() => {});
  // When the connection is slow or assets do not arrive, show the still picture and text first.
  // Switch to the moving picture once everything is ready
  /** Whether the transfers are done and only assembly remains */
  const near = ["/rigs/", ...(still ? [] : ["/films/"])].every((k) =>
      performance.getEntriesByType("resource").some((e) => e.name.includes(k)),
    ),
    quick =
      !behind &&
      (await Promise.race([
        all.then(
          () => true,
          () => false,
        ),
        // On a slow device, it is already close to 1.5 seconds on reaching this point. If the
        // assets have arrived, wait just for the time it takes to assemble them
        new Promise<boolean>((r) =>
          setTimeout(
            () => r(false),
            Math.max(near ? 800 : 0, 1500 - performance.now()),
          ),
        ),
      ]));
  // Show Mia's window even if other assets are missing. Wait a little so as not to get in the way
  // of the first transfers
  void Promise.race([
    Promise.allSettled(need),
    new Promise((r) => setTimeout(r, 3000)),
  ])
    .then(() => guide.cam.load())
    .then(() => {
      // While the stage is not yet running, nothing is drawn inside the window either. Draw one
      // frame before showing it, so that the window is not pitch black
      guide.cam.first(performance.now() / 1000);
      $(".mia").classList.add("seated");
    })
    .catch(() => {});
  if (quick && !still && pager.now === "hero") {
    if (document.hidden) {
      await seen();
      root.classList.add("opening");
    }
    dawn(x);
    root.classList.add("ready", "live");
    plates();
    setTimeout(() => root.classList.remove("opening"), 1220 + FLY * 1000);
    await x.start();
    void begin();
  } else {
    root.classList.remove("opening");
    if (!quick) {
      poster(true);
      root.classList.add("ready");
      // The opening film will no longer be played. Give the connection to the pictures needed now
      if (!still) x.clipOf("intro", "hero").cancel();
    }
    x.target = body.dataset.shot as ShotId;
    const late = x.late();
    if (!quick) void begin();
    await late;
    root.classList.add("ready", "live");
    poster(false);
    if (quick) void begin();
  }
  x.go(body.dataset.shot as ShotId);
}
boot().catch((e) => {
  // Even after an unexpected failure, keep the text readable
  root.classList.remove("opening");
  root.classList.add("nogl", "ready");
  throw e;
});

addEventListener(
  "pointermove",
  (e) => {
    const r = guide.cam.canvas.getBoundingClientRect();
    guide.cam.look = [
      (e.clientX - r.left - r.width / 2) / (innerWidth * 0.5),
      -(e.clientY - r.top - r.height / 2) / (innerHeight * 0.5),
    ];
  },
  { passive: true },
);
