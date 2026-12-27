/**
 * The file viewer's arithmetic: zoom, fit, the page in view, what to draw and what to give back,
 * when the wheel turns a page, and the reading of what a program kept or was told. Plain data and
 * pure functions, so that a test runs them without a browser.
 */

/** How the pages stand: all of them one under another, or one at a time. */
export type ViewerMode = 'all' | 'one';

/** The size of what is shown: a scale (1 is its own size), or fitted to the width or whole into the room. */
export type ViewerZoom = number | 'width' | 'page';

/** What a person chose, for a program to keep and hand back to the next viewer. */
export interface ViewerLook {
  readonly mode: ViewerMode;
  readonly zoom: ViewerZoom;
}

/** The look as it stands on the screen. */
export interface ViewerShown extends ViewerLook {
  /** Whether a page in view is drawn less sharp than the screen could show it, so that the drawings stay
   *  within their bound of memory. The viewer says so itself; it is nothing to keep. */
  readonly softer: boolean;
}

/** A page's size in CSS pixels at scale 1. */
export interface ViewerPageSize {
  readonly width: number;
  readonly height: number;
}

/** What a viewer can be told to do, by a word or by the number of a page (from 1). */
export type ViewerCommand =
  | 'in' | 'out' | 'fit-width' | 'fit-page' | 'actual'
  | 'next' | 'previous' | 'first' | 'last' | 'one' | 'all' | 'print'
  | 'play' | 'pause' | 'mute' | 'full' | 'back' | 'forward' | 'louder' | 'quieter'
  | { readonly page: number };

const COMMANDS: readonly string[] = [
  'in', 'out', 'fit-width', 'fit-page', 'actual', 'next', 'previous', 'first', 'last', 'one', 'all', 'print',
  'play', 'pause', 'mute', 'full', 'back', 'forward', 'louder', 'quieter',
];

/** The smallest scale a person can choose. */
export const VIEWER_ZOOM_LEAST = 0.25;
/** The largest. */
export const VIEWER_ZOOM_MOST = 5;
/** One press of a zoom button, or of its key. */
export const VIEWER_ZOOM_STEP = 1.25;
/** The scales the zoom's menu offers. */
export const VIEWER_ZOOMS: readonly number[] = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 5];
/** The room round a page, in pixels. */
export const VIEWER_GAP = 12;
/** What a viewer begins with when nothing was kept. */
export const DEFAULT_VIEWER_LOOK: ViewerLook = { mode: 'all', zoom: 'width' };

/** Fitting makes nothing larger than this: a small picture stays one. */
const FIT_MOST = 2;

/** Whether `value`, from anywhere, is a command a viewer knows. */
export function isViewerCommand(value: unknown): value is ViewerCommand {
  if (typeof value === 'string') return COMMANDS.includes(value);
  return typeof value === 'object' && value !== null && Number.isInteger((value as { page?: unknown }).page);
}

/** The look in `value`, from a store or another window: each part by itself, the default where it is none. */
export function readViewerLook(value: unknown): ViewerLook {
  const { mode, zoom } = (typeof value === 'object' && value !== null ? value : {}) as { mode?: unknown; zoom?: unknown };
  return {
    mode: mode === 'one' || mode === 'all' ? mode : DEFAULT_VIEWER_LOOK.mode,
    zoom: zoom === 'width' || zoom === 'page' ? zoom
      : typeof zoom === 'number' && Number.isFinite(zoom) ? clampZoom(zoom)
        : DEFAULT_VIEWER_LOOK.zoom,
  };
}

/** `scale` within the bounds; `most` is lower where what is shown would grow too tall. */
export function clampZoom(scale: number, most: number = VIEWER_ZOOM_MOST): number {
  return Math.max(VIEWER_ZOOM_LEAST, Math.min(VIEWER_ZOOM_MOST, Math.max(VIEWER_ZOOM_LEAST, most), scale));
}

/** The scale after a turn of the wheel by `delta` (in lines where `lines`): a tenth for a notch of a
 *  mouse, as little as the fingers move on a trackpad. */
export function wheelZoom(scale: number, delta: number, lines = false): number {
  const moved = lines ? delta * 16 : delta;
  return scale * Math.exp(-Math.max(-10, Math.min(10, moved)) / 100);
}

/** The scale `zoom` stands for in a room, for a page beside others of at most `widest` pixels. */
export function scaleOf(zoom: ViewerZoom, page: ViewerPageSize, widest: number, room: ViewerPageSize, most?: number): number {
  if (typeof zoom === 'number') return clampZoom(zoom, most);
  const across = (room.width - 2 * VIEWER_GAP) / widest;
  const scale = zoom === 'width' ? across : Math.min((room.width - 2 * VIEWER_GAP) / page.width, (room.height - 2 * VIEWER_GAP) / page.height);
  // A photo of 6,000 pixels stands whole on a phone too: a fit may be smaller than a person can choose.
  return Math.max(0.01, Math.min(FIT_MOST, most === undefined ? scale : Math.min(scale, Math.max(VIEWER_ZOOM_LEAST, most))));
}

/** Where each page begins, from the top of all, at `scale`. */
export function pageTops(pages: readonly ViewerPageSize[], scale: number): number[] {
  let top = VIEWER_GAP;
  return pages.map((page) => {
    const at = top;
    top += page.height * scale + VIEWER_GAP;
    return at;
  });
}

/** The page a reader is at: the last that begins above a third of the room. */
export function pageInView(tops: readonly number[], scrolled: number, room: number): number {
  const line = scrolled + room / 3;
  let low = 0;
  let high = tops.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((tops[middle] ?? 0) <= line) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** The pages to have drawn, the nearest first, and those whose drawing is kept; every other is given back. */
export function pagesToDraw(
  pages: readonly ViewerPageSize[], tops: readonly number[], scale: number, scrolled: number, room: number,
): { readonly draw: number[]; readonly keep: ReadonlySet<number> } {
  const middle = scrolled + room / 2;
  const draw: number[] = [];
  const keep = new Set<number>();
  const far = new Map<number, number>();
  pages.forEach((page, at) => {
    const from = tops[at] ?? 0;
    const to = from + page.height * scale;
    if (to < scrolled - 2 * room || from > scrolled + 3 * room) return;
    keep.add(at);
    if (to < scrolled - room / 2 || from > scrolled + 1.5 * room) return;
    far.set(at, Math.max(0, from - middle, middle - to));
    draw.push(at);
  });
  draw.sort((a, b) => (far.get(a) ?? 0) - (far.get(b) ?? 0) || a - b);
  return { draw, keep };
}

/** One canvas at most: what every browser still draws, a phone's too. */
const CANVAS_PIXELS = 16_000_000;
const CANVAS_SIDE = 16_384;

/** The pixels of a drawing for one CSS pixel at scale 1: as sharp as the screen, within one canvas. */
export function sharpness(page: ViewerPageSize, scale: number, density: number): number {
  return Math.min(scale * density, Math.sqrt(CANVAS_PIXELS / (page.width * page.height)), CANVAS_SIDE / Math.max(page.width, page.height));
}

/**
 * The share of that sharpness every page keeps so that no place in the document asks for more than
 * `maxPixels` at once: 1 where there is room for all. It hangs on the layout alone and not on where the
 * reader is, or scrolling would have every page drawn again.
 */
export function sharedSharpness(
  pages: readonly ViewerPageSize[], tops: readonly number[], scale: number, density: number, room: number, maxPixels: number,
): number {
  let most = 0;
  let sum = 0;
  let first = 0;
  const pixels = pages.map((page) => page.width * page.height * sharpness(page, scale, density) ** 2);
  pages.forEach((_page, at) => {
    sum += pixels[at]!;
    // `pagesToDraw` draws what lies in two heights of the room.
    while (first < at && tops[at]! - (tops[first]! + pages[first]!.height * scale) > 2 * room) {
      sum -= pixels[first]!;
      first += 1;
    }
    most = Math.max(most, sum);
  });
  return most > maxPixels ? Math.sqrt(maxPixels / most) : 1;
}

/** Whether a width or a height, from a file, is one: positive, and not so long that it cannot be reckoned with. */
export function isLength(value: unknown): value is number {
  return typeof value === 'number' && value > 0 && value <= 1e9;
}

/** What the wheel did up to now, where one page is shown at a time. */
export interface WheelTurns {
  /** The time of the last turn of the wheel, in ms. */
  readonly last: number;
  /** Whether the gesture under way began at the page's end it moves towards, and has turned nothing yet. */
  readonly armed: boolean;
  /** The time a page was last turned. */
  readonly turned: number;
}

export const NO_WHEEL_TURNS: WheelTurns = { last: -Infinity, armed: false, turned: -Infinity };
/** So long a pause begins a new gesture. */
const FRESH = 200;
/** A wheel that goes on turning over a page that stands whole turns one so often. */
const AGAIN = 400;

/**
 * Whether a turn of the wheel turns the page. At a page's end only a fresh gesture does, so that
 * whoever scrolls down to it stops there; a page that stands whole (`whole`) also gives way to a
 * mouse's wheel that goes on.
 */
export function turnByWheel(
  state: WheelTurns, wheel: { readonly delta: number; readonly atEnd: boolean; readonly whole: boolean; readonly now: number },
): { readonly state: WheelTurns; readonly turns: boolean } {
  const armed = wheel.now - state.last > FRESH ? wheel.atEnd : state.armed;
  const goesOn = wheel.whole && Math.abs(wheel.delta) >= 50 && wheel.now - state.turned > AGAIN;
  const turns = wheel.delta !== 0 && wheel.atEnd && (armed || goesOn);
  return { state: { last: wheel.now, armed: armed && !turns, turned: turns ? wheel.now : state.turned }, turns };
}

/** `seconds` as a clock reads them: 0:07, 12:30, 1:02:03. */
export function clockTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  const two = (part: number) => String(part).padStart(2, '0');
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  return hours > 0 ? `${hours}:${two(minutes)}:${two(whole % 60)}` : `${minutes}:${two(whole % 60)}`;
}
