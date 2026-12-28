/**
 * The file viewer's shell: the bar, the keys, the wheel and the fingers over what a program draws.
 * It makes every element itself, by name, takes no markup and asks no address: what a file holds,
 * how it is read, and what it may do are the program's.
 */
import { ownSelect } from '../select.ts';
import { viewerLabelsFor, type ViewerLabels } from '../locales/viewer.ts';
import {
  clampZoom, clockTime, isLength, NO_WHEEL_TURNS, pageInView, pagesToDraw, pageTops, readViewerLook, scaleOf, sharedSharpness, sharpness, turnByWheel, VIEWER_GAP,
  VIEWER_ZOOM_STEP, VIEWER_ZOOMS, wheelZoom, type ViewerCommand, type ViewerLook, type ViewerMode, type ViewerPageSize, type ViewerShown, type ViewerZoom, type WheelTurns,
} from './model.ts';

/** A drawing of one page: a new one each time, and the viewer's from then on, which empties it when the
 *  page is far away. A program neither keeps nor uses it again. */
export type ViewerDrawing = ImageBitmap | HTMLCanvasElement;

/** A document of pages the program draws one by one, as they come into view; a picture is one page. */
export interface PagedDocument {
  readonly kind: 'pages';
  /** One size for each page: a list that is empty, or a size that is no positive number, refuses the document. */
  readonly pages: readonly ViewerPageSize[];
  /** How many pages the file has, where `pages` holds only the first. */
  readonly count?: number;
  /** Page `page` (from 0) with `scale` pixels for one CSS pixel at scale 1. One is asked for at a time; an
   *  answer that has become needless is thrown away, and one that takes longer than `drawTime` has failed. */
  readonly draw: (page: number, scale: number) => ViewerDrawing | Promise<ViewerDrawing>;
  /** Fills `layer`, which lies over the page at `scale`, with the page's text, to select. A layer
   *  that sizes itself by `var(--dotab-viewer-scale)`, the scale in force, stays over its words
   *  where the page's drawing is at its bound and is not made again. */
  readonly text?: (page: number, scale: number, layer: HTMLElement) => void | Promise<void>;
}

/** A document built of elements, laid out by the browser: it is scaled as a whole. */
export interface ElementDocument {
  readonly kind: 'elements';
  /** The element that holds it; the shell puts it into the room. */
  readonly element: HTMLElement;
  /** Its width in CSS pixels at scale 1; without one it is as wide as the room at every scale. */
  readonly width?: number;
  /** Its pages as they stand now, for one at a time; without them it is one run. After some have come or
   *  gone, `refresh` has the viewer ask again. */
  readonly pages?: () => readonly HTMLElement[];
}

/** A video, or sound: an element the program made and gave its file. */
export interface MediaDocument {
  readonly kind: 'media';
  readonly element: HTMLMediaElement;
}

/** What a viewer shows. */
export type ViewerDocument = PagedDocument | ElementDocument | MediaDocument;

/** The words, what was chosen before, and what the program does itself. */
export interface ViewerOptions {
  /** The words, or some of them; what is left out is English. */
  readonly labels?: Partial<ViewerLabels>;
  /** What the person chose before (`readViewerLook` reads it from a store). */
  readonly look?: ViewerLook;
  /** Told whenever the person changes it. */
  readonly onLook?: (look: ViewerShown) => void;
  /** Prints the file; without it there is no such button. */
  readonly print?: () => void;
  /** The most pixels all drawings may have together, at four bytes each; sixty-four million (256 MB)
   *  where none is named. The page farthest away is given back first, and where the pages in view alone
   *  would take more, each is drawn less sharp. The drawing under way comes on top. */
  readonly maxPixels?: number;
  /** The most pages laid out, two thousand where none is named. The viewer says how many are left out. */
  readonly maxPages?: number;
  /** How long the drawing of one page may take, in ms, thirty seconds where none is named. Past it the page
   *  says that it could not be drawn, and the next is asked for. */
  readonly drawTime?: number;
  /** Where the keys are heard: the viewer's own element, or the window of a page that is a viewer alone. */
  readonly keys?: HTMLElement | Window;
}

/** How many pages the file has, and how many of them the viewer shows. */
export interface ViewerStands {
  readonly pages: number;
  readonly shown: number;
}

/** Why a viewer shows nothing: there are no pages or no sound or picture (`empty`); a size is no positive
 *  number (`size`); the first page took too long (`time`); it was taken down before anything stood (`gone`). */
export type ViewerRefusalReason = 'empty' | 'size' | 'time' | 'gone';

/** What `ready` is refused with where the viewer itself refuses. */
export class ViewerRefusal extends Error {
  readonly reason: ViewerRefusalReason;
  constructor(reason: ViewerRefusalReason, message: string) {
    super(message);
    this.name = 'ViewerRefusal';
    this.reason = reason;
  }
}

/** A viewer that stands, for the program that made it. */
export interface ViewerHandle {
  /** Settled once the first page stands (in a viewer that is not shown, once it is); refused with a
   *  `ViewerRefusal`, or with the error of the program's `draw` or of the media where that fails. */
  readonly ready: Promise<ViewerStands>;
  readonly do: (command: ViewerCommand) => void;
  /** Reads a document of elements again after the program changed it. */
  readonly refresh: () => void;
  readonly look: () => ViewerShown;
  readonly destroy: () => void;
}

/** Firefox ends a box a little under eighteen million pixels: what lies below could not be reached. */
const TALLEST = 16_000_000;
/** So long after the last step of a gesture the document is laid out and drawn sharp. */
const SETTLES = 150;
const SVG = 'http://www.w3.org/2000/svg';

/** The bar's signs, as paths of a square of 16. */
const SIGNS = {
  previous: 'M10 3 5 8l5 5',
  next: 'm6 3 5 5-5 5',
  out: 'M3 8h10',
  in: 'M3 8h10M8 3v10',
  one: 'M4 2.5h8v11H4zM1.5 5v6M14.5 5v6',
  print: 'M4.5 6V2.5h7V6M4.5 11.5h-2V6h11v5.5h-2M4.5 9.5h7v4h-7z',
  play: 'M5 3v10l8-5z',
  pause: 'M5.5 3v10M10.5 3v10',
  sound: 'M2.5 6v4H5l3.5 3V3L5 6zM11 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.5 6.5 0 0 1 0 9',
  silent: 'M2.5 6v4H5l3.5 3V3L5 6zM11 6l3.5 4M14.5 6 11 10',
  full: 'M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10',
} as const;
type Sign = keyof typeof SIGNS;

type Teardown = () => void;

/** Shows `source` in `root`, which it fills and empties again on `destroy`. */
export function mountViewer(root: HTMLElement, source: ViewerDocument, options: ViewerOptions = {}): ViewerHandle {
  const page = root.ownerDocument;
  const view = page.defaultView ?? window;
  const words: ViewerLabels = { ...viewerLabelsFor('en'), ...options.labels };
  const teardown: Teardown[] = [];

  function make<K extends keyof HTMLElementTagNameMap>(name: K, part: string, parent: HTMLElement): HTMLElementTagNameMap[K] {
    const made = page.createElement(name);
    made.className = `dotab-viewer__${part}`;
    parent.append(made);
    return made;
  }
  function on(target: EventTarget, kind: string, act: (event: never) => void, how?: AddEventListenerOptions): void {
    target.addEventListener(kind, act as EventListener, how);
    teardown.push(() => target.removeEventListener(kind, act as EventListener, how));
  }
  function sign(button: HTMLElement, name: Sign): void {
    const drawn = page.createElementNS(SVG, 'svg');
    drawn.setAttribute('viewBox', '0 0 16 16');
    drawn.setAttribute('aria-hidden', 'true');
    const path = page.createElementNS(SVG, 'path');
    path.setAttribute('d', SIGNS[name]);
    drawn.append(path);
    button.replaceChildren(drawn);
  }
  function button(name: Sign, title: string, act: () => void): HTMLButtonElement {
    const made = make('button', 'button', bar);
    made.type = 'button';
    made.dataset.act = name;
    called(made, title);
    sign(made, name);
    // Dimmed, it keeps the focus, which a disabled one would drop to the page.
    made.addEventListener('click', () => { if (made.getAttribute('aria-disabled') !== 'true') act(); });
    return made;
  }
  function called(made: HTMLElement, title: string): void {
    made.title = title;
    made.setAttribute('aria-label', title);
  }

  root.replaceChildren();
  root.classList.add('dotab-viewer');
  const bar = make('div', 'bar', root);
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', words.bar);
  teardown.push(() => {
    root.replaceChildren();
    root.classList.remove('dotab-viewer', 'dotab-viewer--one');
  });
  const parts = { page, view, words, bar, make, on, button, called, sign, teardown };
  const refusal = refusalOf(source, options);
  const shown = refusal ? refusedView(refusal, options, parts)
    : source.kind === 'media' ? mediaView(root, source, parts) : documentView(root, source, options, parts);
  on(options.keys ?? root, 'keydown', (event: KeyboardEvent) => {
    if (!event.defaultPrevented && shown.key(event)) event.preventDefault();
  });
  return {
    ready: shown.ready,
    do: shown.do,
    refresh: shown.refresh,
    look: shown.look,
    destroy: () => teardown.splice(0).reverse().forEach((undo) => undo()),
  };
}

interface Parts {
  readonly page: Document;
  readonly view: Window;
  readonly words: ViewerLabels;
  readonly bar: HTMLElement;
  readonly make: <K extends keyof HTMLElementTagNameMap>(name: K, part: string, parent: HTMLElement) => HTMLElementTagNameMap[K];
  readonly on: (target: EventTarget, kind: string, act: (event: never) => void, how?: AddEventListenerOptions) => void;
  readonly button: (name: Sign, title: string, act: () => void) => HTMLButtonElement;
  readonly called: (made: HTMLElement, title: string) => void;
  readonly sign: (button: HTMLElement, name: Sign) => void;
  readonly teardown: Teardown[];
}

interface Shown {
  readonly ready: Promise<ViewerStands>;
  readonly do: (command: ViewerCommand) => void;
  readonly refresh: () => void;
  readonly look: () => ViewerShown;
  /** Whether the key was the viewer's. */
  readonly key: (event: KeyboardEvent) => boolean;
}

const maxPagesOf = (options: ViewerOptions): number => (isLength(options.maxPages) ? Math.max(1, Math.floor(options.maxPages)) : 2000);

/** What is wrong with a document, read before anything is made of it. */
function refusalOf(source: ViewerDocument, options: ViewerOptions): ViewerRefusal | null {
  if (source.kind === 'media') {
    const media = source.element;
    return media.src || media.srcObject || media.querySelector('source') ? null : new ViewerRefusal('empty', 'the media element has no source');
  }
  if (source.kind === 'elements') return source.width === undefined || isLength(source.width) ? null : new ViewerRefusal('size', 'the width is no positive number');
  if (!source.pages.length) return new ViewerRefusal('empty', 'the document has no pages');
  const wrong = source.pages.slice(0, maxPagesOf(options)).findIndex((page) => !page || !isLength(page.width) || !isLength(page.height));
  return wrong < 0 ? null : new ViewerRefusal('size', `the size of page ${wrong + 1} is no positive number`);
}
function refusedView(refusal: ViewerRefusal, options: ViewerOptions, { bar }: Parts): Shown {
  bar.hidden = true;
  const ready = Promise.reject<ViewerStands>(refusal);
  ready.catch(() => {});
  return { ready, do: () => {}, refresh: () => {}, look: () => ({ ...readViewerLook(options.look), softer: false }), key: () => false };
}

const filled = (words: string, values: Readonly<Record<string, number>>): string =>
  words.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));

/** Whether a key pressed on `target` is the control's own: a button's Space, a field's letters. */
const ofControl = (target: EventTarget | null, key: string): boolean => {
  const name = (target as Element | null)?.localName;
  return name === 'input' || name === 'select' || name === 'textarea' || (name === 'button' && (key === ' ' || key === 'Enter'));
};

// --- Pages, and documents of elements ---------------------------------------------------------------

/** A point of the screen. */
interface Point {
  readonly x: number;
  readonly y: number;
}

interface Leaf {
  readonly box: HTMLElement;
  canvas: HTMLCanvasElement | null;
  drawn: number;
}

function documentView(root: HTMLElement, source: PagedDocument | ElementDocument, options: ViewerOptions, parts: Parts): Shown {
  const { page, view, words, bar, make, on, button, called, teardown } = parts;
  const begins = readViewerLook(options.look);
  const maxPixels = isLength(options.maxPixels) ? options.maxPixels : 64_000_000;
  const drawTime = isLength(options.drawTime) ? options.drawTime : 30_000;
  let mode: ViewerMode = begins.mode;
  let zoom: ViewerZoom = begins.zoom;
  let scale = 1;
  let current = 0;
  let turns: WheelTurns = NO_WHEEL_TURNS;

  const sizes = source.kind === 'pages' ? source.pages.slice(0, maxPagesOf(options)) : [];
  const count = source.kind === 'pages' ? Math.max(isLength(source.count) ? Math.floor(source.count) : 0, source.pages.length) : 0;
  const widest = source.kind === 'pages' ? sizes.reduce((most, one) => Math.max(most, one.width), 0) : source.width ?? 0;
  const tall = sizes.reduce((sum, one) => sum + one.height, 0);
  const tallest = tall > 0 ? (TALLEST - sizes.length * VIEWER_GAP) / tall : undefined;
  /** The largest scale of what is laid out. */
  const bound = (): number | undefined => (mode === 'one' ? undefined : tallest);
  /** The pages of a document of elements; asked again, since they may still be arriving. */
  const sections = (): readonly HTMLElement[] => (source.kind === 'elements' ? source.pages?.() ?? [] : leaves.map((leaf) => leaf.box));
  const turnable = (): number => (source.kind === 'pages' ? sizes.length : sections().length);

  // The bar.
  const places = make('span', 'group', bar);
  const previous = button('previous', words.previousPage, () => turn(-1));
  const field = make('input', 'number', bar);
  field.type = 'text';
  field.inputMode = 'numeric';
  field.autocomplete = 'off';
  called(field, words.pageNumber);
  const total = make('span', 'count', bar);
  const next = button('next', words.nextPage, () => turn(1));
  places.append(previous, field, total, next);
  const sizing = make('span', 'group', bar);
  const out = button('out', words.zoomOut, () => step('out'));
  const menu = make('select', 'zoom', bar);
  called(menu, words.zoom);
  const into = button('in', words.zoomIn, () => step('in'));
  sizing.append(out, menu, into);
  teardown.push(ownSelect(menu).release);
  const single = button('one', words.onePage, () => setMode(mode === 'one' ? 'all' : 'one'));
  if (options.print) button('print', words.print, options.print);
  const said = make('span', 'said', bar);
  said.setAttribute('role', 'status');
  const chosen = page.createElement('option');
  const choices = new Map<string, HTMLOptionElement>();
  for (const [value, name] of [
    ['width', words.fitWidth], ['page', words.fitPage], ...VIEWER_ZOOMS.map((one) => [String(one), `${Math.round(one * 100)}%`] as const),
  ] as const) {
    const choice = page.createElement('option');
    choice.value = value;
    choice.textContent = name;
    choices.set(value, choice);
    menu.append(choice);
  }
  chosen.hidden = true;
  chosen.value = 'now';
  menu.addEventListener('change', () => zoomTo(menu.value === 'width' || menu.value === 'page' ? menu.value : Number(menu.value)));
  let typing = false;
  field.addEventListener('input', () => { typing = true; });
  field.addEventListener('blur', () => {
    typing = false;
    tell();
  });
  field.addEventListener('change', () => {
    if (!typing) return;
    typing = false;
    const asked = Number.parseInt(field.value, 10);
    if (Number.isFinite(asked)) goTo(asked - 1);
    tell();
  });
  field.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !typing) return;
    // The number in force again; the key closes nothing of the program's.
    typing = false;
    tell();
    field.select();
    event.preventDefault();
    event.stopPropagation();
  });
  field.addEventListener('focus', () => field.select());

  // The room, and what stands in it.
  const room = make('div', 'room', root);
  room.tabIndex = 0;
  room.setAttribute('role', 'region');
  room.setAttribute('aria-label', words.document);
  const sheet = make('div', 'sheet', room);
  const leaves: Leaf[] = sizes.map((_size, at) => {
    const box = make('div', 'page', sheet);
    box.dataset.page = String(at + 1);
    // A picture; with its text over it, something to read.
    box.setAttribute('role', source.kind === 'pages' && source.text ? 'group' : 'img');
    box.setAttribute('aria-label', filled(words.page, { number: at + 1 }));
    return { box, canvas: null, drawn: 0 };
  });
  if (source.kind === 'elements') {
    const { element, width } = source;
    const was = { width: element.style.width, zoom: element.style.zoom };
    sheet.classList.add('dotab-viewer__sheet--elements');
    sheet.append(element);
    if (width !== undefined) element.style.width = `${width}px`;
    teardown.push(() => {
      Object.assign(element.style, was);
      sections().forEach((section) => section.classList.remove('dotab-viewer__away'));
    });
  }
  const rest = count > sizes.length ? make('p', 'more', sheet) : null;
  if (rest) rest.textContent = filled(words.morePages, { shown: sizes.length, count });

  let tops: number[] = [];
  let share = 1;
  let ready: { done: (value: ViewerStands) => void; failed: (error: unknown) => void } | null = null;
  const standing = new Promise<ViewerStands>((done, failed) => { ready = { done, failed }; });
  // Nobody may be waiting for it.
  standing.catch(() => {});

  /** The size of the page in view, as it is fitted. */
  function sizeNow(): ViewerPageSize {
    if (source.kind === 'pages') return sizes[current]!;
    const section = sections()[current];
    if (!section) return { width: widest || 1, height: 1 };
    const box = section.getBoundingClientRect();
    return { width: box.width / scale || 1, height: box.height / scale || 1 };
  }

  function scaleNow(): number {
    const space = { width: room.clientWidth, height: room.clientHeight };
    if (typeof zoom === 'number') return Math.min(zoom, clampZoom(Infinity, bound()));
    if (source.kind === 'elements' && !widest) return 1;
    const wanted = zoom === 'page' && turnable() === 0 ? 'width' : zoom;
    return scaleOf(wanted, sizeNow(), mode === 'one' && source.kind === 'pages' ? sizeNow().width : widest, space, bound());
  }

  /** Lays everything out at the scale in force, keeping `anchor`, a point of the screen, over the
      same place of the document; the top of the page in view where there is none. */
  function lay(anchor?: Point): void {
    if (!room.clientWidth) return;
    const held = holdAt(anchor);
    sheet.style.transform = '';
    scale = scaleNow();
    if (source.kind === 'pages') {
      leaves.forEach((leaf, at) => {
        const size = sizes[at]!;
        leaf.box.hidden = mode === 'one' && at !== current;
        leaf.box.style.width = `${size.width * scale}px`;
        leaf.box.style.height = `${size.height * scale}px`;
        // What lies over the page grows with it, also where the page is not drawn again.
        leaf.box.style.setProperty('--dotab-viewer-scale', String(scale));
      });
      tops = pageTops(sizes, scale);
      share = mode === 'one' ? sharedSharpness([sizes[current]!], [0], scale, density(), 1, maxPixels)
        : sharedSharpness(sizes, tops, scale, density(), room.clientHeight, maxPixels);
      if (rest) rest.hidden = mode === 'one' && current < sizes.length - 1;
    } else {
      source.element.style.zoom = String(scale);
      showSections();
    }
    root.classList.toggle('dotab-viewer--one', mode === 'one' && turnable() > 0);
    held?.();
    look();
  }

  /** Remembers what lies at a point of the screen; the function answered scrolls it back there. */
  function holdAt(anchor?: Point): (() => void) | null {
    const frame = room.getBoundingClientRect();
    const x = anchor?.x ?? frame.left + room.clientWidth / 2;
    const y = anchor?.y ?? frame.top;
    const boxes = source.kind === 'pages' ? leaves.map((leaf) => leaf.box) : [source.element];
    const box = boxes.length > 1 ? boxes[anchor ? nearest(y - frame.top + room.scrollTop) : current] : boxes[0];
    if (!box || box.hidden) return null;
    const was = box.getBoundingClientRect();
    if (!was.width || !was.height) return null;
    const across = (x - was.left) / was.width;
    const down = (y - was.top) / was.height;
    return () => {
      const now = box.getBoundingClientRect();
      room.scrollLeft += now.left + across * now.width - x;
      room.scrollTop += now.top + down * now.height - y;
    };
  }
  function nearest(from: number): number {
    return mode === 'one' ? current : pageInView(tops, from, 0);
  }

  let arrived = 0;
  function showSections(): void {
    const all = sections();
    arrived = all.length;
    current = Math.max(0, Math.min(current, all.length - 1));
    all.forEach((section, at) => section.classList.toggle('dotab-viewer__away', mode === 'one' && at !== current));
  }

  // --- Drawing the pages in view.
  let queue: number[] = [];
  let kept: ReadonlySet<number> = new Set();
  let busy = false;
  let limit: number | undefined;
  let settle: number | undefined;
  let gone = false;
  /** The pages that hold a drawing, or the word that there is none. */
  const holding = new Set<number>();

  function giveBack(at: number): void {
    const leaf = leaves[at]!;
    // An emptied canvas gives its memory back at once, not when it is collected.
    if (leaf.canvas) leaf.canvas.width = leaf.canvas.height = 0;
    leaf.box.classList.remove('dotab-viewer__page--failed');
    leaf.box.replaceChildren();
    leaf.canvas = null;
    leaf.drawn = 0;
    holding.delete(at);
  }
  function throwAway(drawing: ViewerDrawing | null | undefined): void {
    if (!drawing) return;
    if ('close' in drawing) drawing.close();
    else drawing.width = drawing.height = 0;
  }
  const density = (): number => view.devicePixelRatio || 1;
  const sharp = (at: number): number => sharpness(sizes[at]!, scale, density()) * share;
  const pixelsOf = (at: number): number => (leaves[at]!.canvas ? leaves[at]!.canvas!.width * leaves[at]!.canvas!.height : 0);

  /** Gives drawings back, the farthest page's first, until that of page `at` fits beside the others. What
      is in view and as sharp as it is wanted fits by itself (`sharedSharpness`). */
  function makeRoomFor(at: number, wanted: number, drawn: ReadonlySet<number>): void {
    let pixels = sizes[at]!.width * sizes[at]!.height * wanted ** 2;
    for (const other of holding) if (other !== at) pixels += pixelsOf(other);
    const far = [...holding].filter((other) => other !== at && !(drawn.has(other) && leaves[other]!.drawn === sharp(other)));
    far.sort((a, b) => Math.abs(b - current) - Math.abs(a - current));
    for (const other of far) {
      if (pixels <= maxPixels) return;
      pixels -= pixelsOf(other);
      giveBack(other);
    }
  }

  /** What is in view decides: the pages to draw, those to give back, and the number in the bar. */
  let inView: ReadonlySet<number> = new Set();
  function look(): void {
    if (source.kind === 'pages') {
      if (mode === 'all') current = pageInView(tops, room.scrollTop, room.clientHeight);
      const { draw, keep } = mode === 'one'
        ? { draw: [current], keep: new Set([current - 1, current, current + 1]) }
        : pagesToDraw(sizes, tops, scale, room.scrollTop, room.clientHeight || 1);
      kept = keep;
      inView = new Set(draw);
      for (const at of [...holding]) if (!keep.has(at)) giveBack(at);
      queue = draw.filter((at) => leaves[at]!.drawn !== sharp(at));
      drawNext();
    } else {
      if (arrived !== turnable()) showSections();
      if (mode === 'all') current = sectionInView();
      ready?.done({ pages: turnable(), shown: turnable() });
      ready = null;
    }
    tell();
  }
  function sectionInView(): number {
    const line = room.getBoundingClientRect().top + room.clientHeight / 3;
    const all = sections();
    let at = 0;
    while (at + 1 < all.length && all[at + 1]!.getBoundingClientRect().top <= line) at += 1;
    return at;
  }

  function drawNext(): void {
    // Not while a gesture goes on: its end asks for what it left in view.
    if (busy || gone || settle !== undefined || source.kind !== 'pages') return;
    const at = queue.shift();
    if (at === undefined) return;
    busy = true;
    const wanted = sharp(at);
    makeRoomFor(at, wanted, inView);
    let late = false;
    const asked = Promise.resolve().then(() => source.draw(at, wanted));
    asked.then((drawing) => { if (late || gone) throwAway(drawing); }, () => {});
    const tooLong = new Promise<never>((_done, no) => {
      limit = view.setTimeout(() => {
        late = true;
        no(new ViewerRefusal('time', `page ${at + 1} was not drawn within ${drawTime} ms`));
      }, drawTime);
    });
    Promise.race([asked, tooLong]).then((drawing) => {
      if (gone) return;
      if (kept.has(at)) put(at, wanted, drawing);
      else throwAway(drawing);
      ready?.done({ pages: count, shown: sizes.length });
      ready = null;
    }).catch((error: unknown) => {
      if (gone) return;
      if (ready) {
        ready.failed(error);
        ready = null;
        return;
      }
      if (!kept.has(at)) return;
      const leaf = leaves[at]!;
      giveBack(at);
      holding.add(at);
      leaf.drawn = wanted;
      leaf.box.classList.add('dotab-viewer__page--failed');
      leaf.box.textContent = words.pageFailed;
    }).then(() => {
      view.clearTimeout(limit);
      busy = false;
      drawNext();
    });
  }

  function put(at: number, wanted: number, drawing: ViewerDrawing): void {
    if (source.kind !== 'pages') return;
    const leaf = leaves[at]!;
    let canvas: HTMLCanvasElement;
    if ('getContext' in drawing) canvas = drawing;
    else {
      canvas = page.createElement('canvas');
      canvas.width = drawing.width;
      canvas.height = drawing.height;
      canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(drawing);
    }
    giveBack(at);
    holding.add(at);
    leaf.canvas = canvas;
    leaf.drawn = wanted;
    leaf.box.append(canvas);
    const { text } = source;
    if (text) {
      const layer = make('div', 'text', leaf.box);
      Promise.resolve().then(() => text(at, scale, layer)).catch(() => layer.remove());
    }
  }

  // --- What the person chooses.
  /** Whether a page in view has fewer pixels than the screen could show. */
  const softer = (): boolean => source.kind === 'pages' && [...inView].some((at) => sharp(at) < scale * density() * 0.999);
  const standsNow = (): ViewerShown => ({ mode, zoom: typeof zoom === 'number' ? clampZoom(zoom) : zoom, softer: softer() });
  /** Within what a person can choose; from a fit that is smaller still, up step by step and no further down. */
  const bounded = (to: number): number => Math.max(Math.min(clampZoom(0), zoomNow()), Math.min(clampZoom(Infinity, bound()), to));
  const smallest = (): boolean => zoomNow() <= clampZoom(0);
  function changed(): void { options.onLook?.(standsNow()); }

  function zoomTo(to: ViewerZoom): void {
    const next = typeof to === 'number' ? bounded(to) : to;
    endGesture();
    zoom = next;
    lay();
    changed();
  }

  /** The gesture under way: its point, what it began at, and the layout it has asked for. While it lasts
      `zoom` is a number, ahead of `scale`. */
  let gesture: Point | null = null;
  let frame = 0;
  const zoomNow = (): number => (gesture && typeof zoom === 'number' ? zoom : scale);
  /** One step of a gesture about a point. Pages are laid out once a frame, and what they hold is stretched
      with them; elements are stretched whole. All is laid out and drawn sharp when the gesture has ended. */
  function stretch(by: number, anchor: Point): void {
    // A fit that is smaller than a person can choose stays the fit.
    if (by < 1 && smallest()) return;
    const to = bounded(zoomNow() * by);
    if (source.kind === 'pages') {
      frame ||= view.requestAnimationFrame(() => {
        frame = 0;
        if (gesture) lay(gesture);
      });
    } else {
      const box = sheet.getBoundingClientRect();
      if (!gesture) sheet.style.transformOrigin = `${anchor.x - box.left}px ${anchor.y - box.top}px`;
      sheet.style.transform = `scale(${to / scale})`;
      write(to);
    }
    gesture = anchor;
    zoom = to;
    view.clearTimeout(settle);
    settle = view.setTimeout(() => {
      endGesture();
      lay(anchor);
      changed();
    }, SETTLES);
  }
  /** What comes next begins where the gesture has come to. */
  function endGesture(): void {
    view.clearTimeout(settle);
    view.cancelAnimationFrame(frame);
    settle = undefined;
    frame = 0;
    gesture = null;
  }
  teardown.push(() => {
    gone = true;
    endGesture();
    view.clearTimeout(limit);
    for (const at of [...holding]) giveBack(at);
    ready?.failed(new ViewerRefusal('gone', 'the viewer was taken down'));
    ready = null;
  });

  function setMode(to: ViewerMode): void {
    if (to === mode || turnable() === 0) return;
    const at = current;
    endGesture();
    mode = to;
    lay();
    goTo(at);
    changed();
  }

  /** Shows page `to` from its top, or from its foot when one leaves the page after it. */
  function goTo(to: number, foot = false): void {
    const last = turnable() - 1;
    if (last < 0) return;
    const at = Math.max(0, Math.min(last, to));
    if (mode === 'one') {
      current = at;
      lay();
      room.scrollTop = foot ? room.scrollHeight : 0;
      return;
    }
    const box = sections()[at]!;
    room.scrollTop += box.getBoundingClientRect().top - room.getBoundingClientRect().top - VIEWER_GAP;
    look();
  }
  function turn(by: number, foot = false): boolean {
    const to = current + by;
    if (to < 0 || to >= turnable()) return false;
    goTo(to, foot);
    return true;
  }

  function write(at: number): void {
    const percent = Math.round(at * 100);
    const exact = VIEWER_ZOOMS.find((one) => Math.round(one * 100) === percent);
    if (exact !== undefined) {
      choices.get(String(exact))!.selected = true;
      return;
    }
    chosen.textContent = `${percent}%`;
    // Among the others by its size: the arrows on the closed menu go on from there.
    const after = VIEWER_ZOOMS.find((one) => one > at);
    const place = after === undefined ? null : choices.get(String(after))!;
    if (chosen.parentNode !== menu || chosen.nextSibling !== place) menu.insertBefore(chosen, place);
    chosen.selected = true;
  }
  const dim = (one: HTMLElement, off: boolean): void => one.setAttribute('aria-disabled', String(off));
  let heard = -1;
  let toldSofter = false;
  let saying: number | undefined;
  /** The bar says what stands. */
  function tell(): void {
    const pages = turnable();
    places.hidden = pages === 0 || (source.kind === 'pages' && count === 1);
    single.hidden = places.hidden;
    if (!typing) field.value = String(current + 1);
    total.textContent = filled(words.ofPages, { count: source.kind === 'pages' ? count : pages });
    dim(previous, current <= 0);
    dim(next, current >= pages - 1);
    single.setAttribute('aria-pressed', String(mode === 'one'));
    const now = zoomNow();
    dim(out, smallest());
    dim(into, now >= clampZoom(Infinity, bound()));
    const same = typeof zoom === 'number' ? null : choices.get(zoom);
    write(now);
    menu.dataset.fits = same ? String(zoom) : '';
    const soft = softer();
    menu.title = (same ? `${words.zoom}: ${same.textContent}` : words.zoom) + (soft ? `. ${words.softer}` : '');
    if (!soft) toldSofter = false;
    // Heard where the reader stops, not at every page passed; and not before the first turn.
    if (heard < 0) heard = current;
    view.clearTimeout(saying);
    if (heard !== current || (soft && !toldSofter)) {
      saying = view.setTimeout(() => {
        const says = heard === current ? [] : [`${current + 1} ${total.textContent}`];
        if (soft && !toldSofter) says.push(words.softer);
        heard = current;
        toldSofter = soft;
        said.textContent = says.join('. ');
      }, 400);
    }
  }
  teardown.push(() => view.clearTimeout(saying));

  // --- The wheel, the fingers, the keys.
  const fits = (): boolean => room.scrollHeight <= room.clientHeight + 1;
  const atEnd = (down: boolean): boolean => (down ? room.scrollTop + room.clientHeight >= room.scrollHeight - 1 : room.scrollTop <= 0);
  on(root, 'wheel', (event: WheelEvent) => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      if (event.deltaY) stretch(wheelZoom(1, event.deltaY, event.deltaMode === 1), { x: event.clientX, y: event.clientY });
      return;
    }
    if (mode !== 'one' || !turnable() || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const down = event.deltaY > 0;
    const delta = event.deltaMode === 1 ? event.deltaY * 40 : event.deltaY;
    const seen = turnByWheel(turns, { delta, atEnd: atEnd(down), whole: fits(), now: event.timeStamp });
    turns = seen.state;
    if (seen.turns && turn(down ? 1 : -1, !down)) event.preventDefault();
  }, { passive: false });

  let pinch: number | null = null;
  let swipe: Point | null = null;
  const spread = (touches: TouchList): number => Math.hypot(touches[0]!.clientX - touches[1]!.clientX, touches[0]!.clientY - touches[1]!.clientY);
  on(room, 'touchstart', (event: TouchEvent) => {
    pinch = event.touches.length === 2 ? spread(event.touches) : null;
    const one = event.touches[0];
    swipe = event.touches.length === 1 && one ? { x: one.clientX, y: one.clientY } : null;
    if (pinch !== null) event.preventDefault();
  }, { passive: false });
  on(room, 'touchmove', (event: TouchEvent) => {
    if (pinch === null || event.touches.length !== 2) return;
    event.preventDefault();
    const now = spread(event.touches);
    const [a, b] = [event.touches[0]!, event.touches[1]!];
    if (pinch > 0 && now > 0) stretch(now / pinch, { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
    pinch = now;
  }, { passive: false });
  on(room, 'touchend', (event: TouchEvent) => {
    const lifted = event.changedTouches[0];
    if (swipe && lifted && mode === 'one' && room.scrollWidth <= room.clientWidth + 1) {
      const across = lifted.clientX - swipe.x;
      if (Math.abs(across) > 60 && Math.abs(across) > 2 * Math.abs(lifted.clientY - swipe.y)) turn(across < 0 ? 1 : -1);
    }
    if (event.touches.length < 2) pinch = null;
    swipe = null;
  });

  function step(command: ViewerCommand): void {
    if (typeof command === 'object') goTo(command.page - 1);
    else if (command === 'in') zoomTo(zoomNow() * VIEWER_ZOOM_STEP);
    else if (command === 'out') { if (!smallest()) zoomTo(zoomNow() / VIEWER_ZOOM_STEP); }
    else if (command === 'fit-width') zoomTo('width');
    else if (command === 'fit-page') zoomTo('page');
    else if (command === 'actual') zoomTo(1);
    else if (command === 'next') turn(1);
    else if (command === 'previous') turn(-1);
    else if (command === 'first') goTo(0);
    else if (command === 'last') goTo(turnable() - 1);
    else if (command === 'one' || command === 'all') setMode(command);
    else if (command === 'print') options.print?.();
  }

  function scroll(by: number): void {
    if (mode === 'one' && turnable() && atEnd(by > 0) && turn(by > 0 ? 1 : -1, by < 0)) return;
    room.scrollTop += by;
  }
  function key(event: KeyboardEvent): boolean {
    const { key: pressed } = event;
    if (event.altKey) return false;
    const zooms: Readonly<Record<string, ViewerCommand>> = { '+': 'in', '=': 'in', '-': 'out', '0': 'fit-width' };
    const typed = ofControl(event.target, pressed);
    if (event.ctrlKey || event.metaKey) {
      if (!Object.hasOwn(zooms, pressed)) return false;
      step(zooms[pressed]!);
      return true;
    }
    if (typed) return false;
    const wide = room.scrollWidth > room.clientWidth + 1;
    const far = room.clientHeight * 0.9;
    const acts: Readonly<Record<string, () => void>> = {
      ArrowDown: () => scroll(60),
      ArrowUp: () => scroll(-60),
      ArrowRight: () => { if (wide) room.scrollLeft += 60; else turn(1); },
      ArrowLeft: () => { if (wide) room.scrollLeft -= 60; else turn(-1); },
      PageDown: () => scroll(far),
      PageUp: () => scroll(-far),
      ' ': () => scroll(event.shiftKey ? -far : far),
      Home: () => { if (turnable()) goTo(0); else room.scrollTop = 0; },
      End: () => { if (mode === 'one' && turnable()) goTo(turnable() - 1); else room.scrollTop = room.scrollHeight; },
    };
    if (Object.hasOwn(zooms, pressed)) step(zooms[pressed]!);
    // With Shift the browser makes a selection of text longer.
    else if (Object.hasOwn(acts, pressed) && (!event.shiftKey || pressed === ' ')) acts[pressed]!();
    else return false;
    return true;
  }

  let due = 0;
  on(room, 'scroll', () => {
    if (due) return;
    due = view.requestAnimationFrame(() => {
      due = 0;
      look();
    });
  }, { passive: true });
  // The end of a gesture lays out by itself.
  const watch = new ResizeObserver(() => { if (settle === undefined) lay(); });
  watch.observe(room);
  teardown.push(() => {
    watch.disconnect();
    view.cancelAnimationFrame(due);
  });
  lay();
  return { ready: standing, do: step, refresh: () => lay(), look: standsNow, key };
}

// --- A video or sound -------------------------------------------------------------------------------

function mediaView(root: HTMLElement, source: MediaDocument, parts: Parts): Shown {
  const { page, view, words, bar, make, on, button, called, sign, teardown } = parts;
  const media = source.element;
  media.controls = false;
  media.autoplay = false;
  media.pause();
  // Without the head of the file nothing says that it can be played.
  if (media.preload === 'none') media.preload = 'metadata';
  const room = make('div', 'room', root);
  room.classList.add('dotab-viewer__room--media');
  room.tabIndex = 0;
  room.setAttribute('role', 'region');
  room.setAttribute('aria-label', words.document);
  room.append(media);

  const play = button('play', words.play, toggle);
  const place = make('input', 'time', bar);
  place.type = 'range';
  place.min = '0';
  place.step = '0.1';
  called(place, words.time);
  const clock = make('span', 'count', bar);
  const mute = button('sound', words.mute, () => { media.muted = !media.muted; });
  const level = make('input', 'level', bar);
  level.type = 'range';
  level.min = '0';
  level.max = '1';
  level.step = '0.05';
  called(level, words.volume);
  const full = button('full', words.fullWindow, whole);
  full.hidden = !page.fullscreenEnabled;

  function toggle(): void {
    if (media.paused) media.play().catch(() => {});
    else media.pause();
  }
  function whole(): void {
    (page.fullscreenElement ? page.exitFullscreen() : root.requestFullscreen()).catch(() => {});
  }
  const long = (): number => (Number.isFinite(media.duration) ? media.duration : 0);
  function seek(to: number): void { media.currentTime = Math.max(0, Math.min(long(), to)); }
  function loud(to: number): void {
    media.volume = Math.max(0, Math.min(1, to));
    media.muted = media.volume === 0;
  }
  function tell(): void {
    called(play, media.paused ? words.play : words.pause);
    sign(play, media.paused ? 'play' : 'pause');
    place.max = String(long());
    place.value = String(media.currentTime);
    place.setAttribute('aria-valuetext', `${clockTime(media.currentTime)} / ${clockTime(long())}`);
    clock.textContent = `${clockTime(media.currentTime)} / ${clockTime(long())}`;
    called(mute, media.muted ? words.unmute : words.mute);
    sign(mute, media.muted ? 'silent' : 'sound');
    level.value = String(media.muted ? 0 : media.volume);
  }
  for (const kind of ['play', 'pause', 'ended', 'timeupdate', 'seeked', 'durationchange', 'volumechange']) on(media, kind, tell);
  on(media, 'click', toggle);
  place.addEventListener('input', () => seek(Number(place.value)));
  level.addEventListener('input', () => loud(Number(level.value)));

  const ready = new Promise<ViewerStands>((done, no) => {
    const stands = () => done({ pages: 1, shown: 1 });
    const failed = () => {
      if (!room.contains(media)) return;
      const says = make('p', 'failed', room);
      says.setAttribute('role', 'alert');
      says.textContent = words.mediaFailed;
      media.remove();
      bar.hidden = true;
      no(media.error ?? new Error('the media could not be played'));
    };
    if (media.error) failed();
    else if (media.readyState >= 1) stands();
    on(media, 'loadedmetadata', stands);
    // One of its `source` elements fails by itself; when it was the last, the media has none.
    on(media, 'error', (event: Event) => {
      if (event.target === media) failed();
      else view.setTimeout(() => { if (media.networkState === media.NETWORK_NO_SOURCE) failed(); }, 100);
    }, { capture: true });
    teardown.push(() => no(new ViewerRefusal('gone', 'the viewer was taken down')));
  });
  ready.catch(() => {});
  teardown.push(() => media.pause());
  tell();

  function step(command: ViewerCommand): void {
    if (command === 'play') media.play().catch(() => {});
    else if (command === 'pause') media.pause();
    else if (command === 'mute') media.muted = !media.muted;
    else if (command === 'full') whole();
    else if (command === 'back') seek(media.currentTime - 5);
    else if (command === 'forward') seek(media.currentTime + 5);
    else if (command === 'louder') loud(media.volume + 0.1);
    else if (command === 'quieter') loud(media.volume - 0.1);
  }
  function key(event: KeyboardEvent): boolean {
    if (event.ctrlKey || event.metaKey || event.altKey) return false;
    const name = (event.target as Element | null)?.localName;
    if ((name === 'button' && (event.key === ' ' || event.key === 'Enter')) || (name === 'input' && event.key.startsWith('Arrow'))) return false;
    // With Hangul or another script switched on, a key gives no Latin letter: its place on the keyboard does.
    const letter = /^[a-z]$/i.test(event.key) ? event.key : /^Key([A-Z])$/.exec(event.code)?.[1] ?? '';
    const pressed = letter ? letter.toLowerCase() : event.key;
    const acts: Readonly<Record<string, () => void>> = {
      ' ': toggle, k: toggle, m: () => step('mute'), f: whole,
      ArrowLeft: () => step('back'), ArrowRight: () => step('forward'), ArrowUp: () => step('louder'), ArrowDown: () => step('quieter'),
      Home: () => seek(0), End: () => seek(long()),
    };
    if (!Object.hasOwn(acts, pressed)) return false;
    acts[pressed]!();
    return true;
  }
  return { ready, do: step, refresh: tell, look: () => ({ ...readViewerLook(null), softer: false }), key };
}
