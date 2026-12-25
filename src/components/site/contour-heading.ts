/**
 * Script of the 404 page. It draws the large number of the heading as a hill of a map whose contour
 * lines move slowly, on the canvas behind it, and a hill grows under the pointer. The number of the
 * HTML gives the place, the size and the font. It stays on the page, and only fades out when the first
 * picture is there (`data-drawn`), so without script or canvas it is the heading.
 *
 * With `prefers-reduced-motion: reduce` it draws one picture that stands still.
 */
import {
  blurField,
  HILLS_TOP,
  hillsAt,
  TEXT_HEIGHT,
  traceContours,
} from "./contour-map";

/**
 * CSS pixels of a cell of the field. The number of a narrow window needs smaller ones, and a large
 * window gets larger ones, because every cell is work for every frame.
 */
const CELL = { narrow: 5, wide: 7 };
const NARROW = 700;
const MOST_CELLS = 20_000;

/** CSS pixels that a unit of `hillsAt` is wide. */
const HILL_WIDTH = 210;

/** The hill under the pointer: its height, and its radius in CSS pixels. */
const POINTER_HILL = { height: 5, radius: 150 };

/** Levels that the lines climb in a second. */
const CLIMB = 0.16;

/** Seconds in which the number rises out of the map. */
const RISE = 1.8;

/** Every fourth line is a strong one, as on a map. */
const STRONG_EVERY = 4;

function start(map: HTMLElement, canvas: HTMLCanvasElement): void {
  const text = map.querySelector("b");
  const context = canvas.getContext("2d");
  if (text === null || context === null) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const { color, fontFamily, fontWeight } = getComputedStyle(text);
  const accent = getComputedStyle(map).getPropertyValue("--keyword");

  let cell = CELL.wide;
  let width = 0;
  let height = 0;
  let plateau = new Float32Array();
  let field = new Float32Array();
  const pointer = { x: 0, y: 0, height: 0, isOver: false };
  const startedAt = performance.now();
  let frame = 0;

  /** Fits the canvas to the map, and draws the number into the field where the HTML has it. */
  const measure = () => {
    const box = map.getBoundingClientRect();
    const scale = Math.min(devicePixelRatio, 2);
    canvas.width = Math.round(box.width * scale);
    canvas.height = Math.round(box.height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.lineCap = "round";
    cell = Math.max(
      box.width < NARROW ? CELL.narrow : CELL.wide,
      Math.sqrt((box.width * box.height) / MOST_CELLS),
    );
    width = Math.ceil(box.width / cell) + 1;
    height = Math.ceil(box.height / cell) + 1;
    field = new Float32Array(width * height);

    const stamp = new OffscreenCanvas(width, height).getContext("2d");
    if (stamp === null) return;
    const size = Number.parseFloat(getComputedStyle(text).fontSize) / cell;
    const place = text.getBoundingClientRect();
    stamp.font = `${fontWeight} ${size}px ${fontFamily}`;
    stamp.letterSpacing = `${Number.parseFloat(getComputedStyle(text).letterSpacing) / cell}px`;
    const content = text.textContent;
    const ink = stamp.measureText(content);
    const middle = (place.top + place.height / 2 - box.top) / cell;
    const baseline =
      middle + (ink.fontBoundingBoxAscent - ink.fontBoundingBoxDescent) / 2;
    stamp.fillText(content, (place.left - box.left) / cell, baseline);
    const { data } = stamp.getImageData(0, 0, width, height);
    plateau = Float32Array.from(field, (_, i) => data[i * 4 + 3] / 255);
    blurField(plateau, width, height, Math.max(1, Math.round(size * 0.022)));
  };

  const draw = (now: number) => {
    frame = 0;
    const time = still.matches ? RISE : (now - startedAt) / 1000;
    const rest = Math.max(0, 1 - time / RISE);
    const textHeight = TEXT_HEIGHT * (1 - rest ** 3);
    pointer.height += ((pointer.isOver ? 1 : 0) - pointer.height) * 0.08;
    const hill = still.matches ? 0 : pointer.height * POINTER_HILL.height;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const at = y * width + x;
        let z =
          hillsAt((x * cell) / HILL_WIDTH, (y * cell) / HILL_WIDTH, time) +
          plateau[at] * textHeight;
        if (hill > 0.05) {
          const dx = (x * cell - pointer.x) / POINTER_HILL.radius;
          const dy = (y * cell - pointer.y) / POINTER_HILL.radius;
          z += hill * Math.exp(-(dx * dx + dy * dy));
        }
        field[at] = z;
      }
    }

    const climbed = time * CLIMB;
    const turns = Math.floor(climbed);
    const paths = new Map<number, Path2D>();
    traceContours(
      field,
      width,
      height,
      climbed - turns,
      (level, x1, y1, x2, y2) => {
        let path = paths.get(level);
        if (path === undefined) {
          path = new Path2D();
          paths.set(level, path);
        }
        path.moveTo(x1 * cell, y1 * cell);
        path.lineTo(x2 * cell, y2 * cell);
      },
    );
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const [level, path] of paths) {
      // A line stays strong while it climbs: its number is the level it had at the start.
      const isStrong = (level - turns) % STRONG_EVERY === 0;
      // The line turns orange as it climbs out of the hills.
      const heat = level + climbed - turns - HILLS_TOP + 1;
      const share = Math.min(1, Math.max(0, heat));
      context.lineWidth = isStrong ? 1.8 : 1.2;
      context.strokeStyle = color;
      context.globalAlpha = (isStrong ? 0.4 : 0.2) * (1 - share);
      context.stroke(path);
      context.strokeStyle = accent;
      context.globalAlpha = (isStrong ? 1 : 0.8) * share;
      context.stroke(path);
    }
    map.dataset.drawn = "";
    if (!still.matches) next();
  };

  const next = () => {
    if (frame === 0) frame = requestAnimationFrame(draw);
  };
  const point = (event: PointerEvent) => {
    const box = map.getBoundingClientRect();
    pointer.x = event.clientX - box.left;
    pointer.y = event.clientY - box.top;
    pointer.isOver = true;
  };
  map.addEventListener("pointermove", point);
  map.addEventListener("pointerdown", point);
  map.addEventListener("pointerleave", () => {
    pointer.isOver = false;
  });
  still.addEventListener("change", next);
  new ResizeObserver(() => {
    measure();
    next();
  }).observe(map);
}

const map = document.querySelector<HTMLElement>(".lost");
const canvas = map?.querySelector("canvas");
if (map && canvas) {
  // The number is drawn once, so its font has to be there first.
  void document.fonts.ready.then(() => start(map, canvas));
}
