/**
 * The file viewer's shell: the bar, the keys, the wheel and the fingers over what a program draws.
 * It makes every element itself, by name, takes no markup and asks no address: what a file holds,
 * how it is read, and what it may do are the program's.
 */
import { viewerLabelsFor, type ViewerLabels } from '../locales/viewer.ts';
import {
  clampZoom, clockTime, NO_WHEEL_TURNS, pageInView, pagesToDraw, pageTops, readViewerLook, scaleOf, sharpness, turnByWheel, VIEWER_GAP,
  VIEWER_ZOOM_STEP, VIEWER_ZOOMS, wheelZoom, type ViewerCommand, type ViewerLook, type ViewerMode, type ViewerPageSize, type ViewerZoom, type WheelTurns,
} from './model.ts';

/** A drawing of one page. */
export type ViewerDrawing = ImageBitmap | HTMLCanvasElement;

/** A document of pages the program draws one by one, as they come into view; a picture is one page. */
export interface PagedDocument {
  readonly kind: 'pages';
  readonly pages: readonly ViewerPageSize[];
  /** How many pages the file has, where `pages` holds only the first. */
  readonly count?: number;
  /** Page `page` (from 0) with `scale` pixels for one CSS pixel at scale 1. */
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
  /** Its pages as they stand now, for one at a time; without them it is one run. */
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
  readonly onLook?: (look: ViewerLook) => void;
  /** Prints the file; without it there is no such button. */
  readonly print?: () => void;
  /** The most pixels the drawing of one page may have; sixteen million where none is named. */
  readonly maxPixels?: number;
  /** Where the keys are heard: the viewer's own element, or the window of a page that is a viewer alone. */
  readonly keys?: HTMLElement | Window;
}

/** A viewer that stands, for the program that made it. */
export interface ViewerHandle {
  /** Settled once the first page stands, with the number of pages; refused with the error of the
   *  program's `draw` where that page fails. */
  readonly ready: Promise<{ readonly pages: number }>;
  readonly do: (command: ViewerCommand) => void;
  readonly look: () => ViewerLook;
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
    made.addEventListener('click', act);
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
  const shown = source.kind === 'media' ? mediaView(root, source, parts) : documentView(root, source, options, parts);
  on(options.keys ?? root, 'keydown', (event: KeyboardEvent) => {
    if (!event.defaultPrevented && shown.key(event)) event.preventDefault();
  });
  return {
    ready: shown.ready,
    do: shown.do,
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
  readonly ready: Promise<{ readonly pages: number }>;
  readonly do: (command: ViewerCommand) => void;
  readonly look: () => ViewerLook;
  /** Whether the key was the viewer's. */
  readonly key: (event: KeyboardEvent) => boolean;
}

const filled = (words: string, values: Readonly<Record<string, number>>): string =>
  words.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));

/** Whether a key pressed on `target` is the control's own: a button's Space, a field's letters. */
const ofControl = (target: EventTarget | null, key: string): boolean => {
  const name = (target as Element | null)?.localName;
  return name === 'input' || name === 'select' || name === 'textarea' || (name === 'button' && (key === ' ' || key === 'Enter'));
};

// --- Pages, and documents of elements ---------------------------------------------------------------

interface Leaf {
  readonly box: HTMLElement;
  canvas: HTMLCanvasElement | null;
  drawn: number;
}

function documentView(root: HTMLElement, source: PagedDocument | ElementDocument, options: ViewerOptions, parts: Parts): Shown {
  const { page, view, words, bar, make, on, button, called, teardown } = parts;
  const begins = readViewerLook(options.look);
  const maxPixels = options.maxPixels ?? 16_000_000;
  let mode: ViewerMode = begins.mode;
  let zoom: ViewerZoom = begins.zoom;
  let scale = 1;
  let current = 0;
  let turns: WheelTurns = NO_WHEEL_TURNS;

  const sizes = source.kind === 'pages' ? source.pages : [];
  const count = source.kind === 'pages' ? Math.max(source.count ?? 0, sizes.length) : 0;
  const widest = source.kind === 'pages' ? sizes.reduce((most, one) => Math.max(most, one.width), 1) : source.width ?? 0;
  const tall = sizes.reduce((sum, one) => sum + one.height, 0);
  const most = tall > 0 ? (TALLEST - sizes.length * VIEWER_GAP) / tall : undefined;
  /** The pages of a document of elements; asked again, since they may still be arriving. */
  const sections = (): readonly HTMLElement[] => (source.kind === 'elements' ? source.pages?.() ?? [] : leaves.map((leaf) => leaf.box));
  const turnable = (): number => sections().length;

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
  const out = button('out', words.zoomOut, () => zoomTo(scale / VIEWER_ZOOM_STEP));
  const menu = make('select', 'zoom', bar);
  called(menu, words.zoom);
  const into = button('in', words.zoomIn, () => zoomTo(scale * VIEWER_ZOOM_STEP));
  sizing.append(out, menu, into);
  const single = button('one', words.onePage, () => setMode(mode === 'one' ? 'all' : 'one'));
  if (options.print) button('print', words.print, options.print);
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
  menu.prepend(chosen);
  menu.addEventListener('change', () => zoomTo(menu.value === 'width' || menu.value === 'page' ? menu.value : Number(menu.value)));
  let typing = false;
  field.addEventListener('input', () => { typing = true; });
  field.addEventListener('blur', () => {
    typing = false;
    tell();
  });
  field.addEventListener('change', () => {
    typing = false;
    const asked = Number.parseInt(field.value, 10);
    if (Number.isFinite(asked)) goTo(asked - 1);
    tell();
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
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', filled(words.page, { number: at + 1 }));
    return { box, canvas: null, drawn: 0 };
  });
  if (source.kind === 'elements') {
    sheet.classList.add('dotab-viewer__sheet--elements');
    sheet.append(source.element);
    if (source.width !== undefined) source.element.style.width = `${source.width}px`;
  }
  const rest = count > sizes.length ? make('p', 'more', sheet) : null;
  if (rest) rest.textContent = filled(words.morePages, { shown: sizes.length, count });

  let tops: number[] = [];
  let ready: { done: (value: { pages: number }) => void; failed: (error: unknown) => void } | null = null;
  const standing = new Promise<{ pages: number }>((done, failed) => { ready = { done, failed }; });
  // Nobody may be waiting for it.
  standing.catch(() => {});

  /** The size of the page in view, as it is fitted. */
  function sizeNow(): ViewerPageSize {
    if (source.kind === 'pages') return sizes[current] ?? { width: 1, height: 1 };
    const section = sections()[current];
    if (!section) return { width: widest || 1, height: 1 };
    const box = section.getBoundingClientRect();
    return { width: box.width / scale || 1, height: box.height / scale || 1 };
  }

  function scaleNow(): number {
    const space = { width: room.clientWidth, height: room.clientHeight };
    if (source.kind === 'elements' && !widest) return typeof zoom === 'number' ? clampZoom(zoom) : 1;
    const wanted = zoom === 'page' && turnable() === 0 ? 'width' : zoom;
    return scaleOf(wanted, sizeNow(), mode === 'one' && source.kind === 'pages' ? sizeNow().width : widest, space, mode === 'one' ? undefined : most);
  }

  /** Lays everything out at the scale in force, keeping `anchor`, a point of the screen, over the
      same place of the document; the top of the page in view where there is none. */
  function lay(anchor?: { x: number; y: number }): void {
    if (!room.clientWidth) return;
    const held = holdAt(anchor);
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
      if (rest) rest.hidden = mode === 'one';
    } else {
      source.element.style.zoom = String(scale);
      sheet.style.transform = '';
      showSections();
    }
    root.classList.toggle('dotab-viewer--one', mode === 'one' && turnable() > 0);
    held?.();
    look();
  }

  /** Remembers what lies at a point of the screen; the function answered scrolls it back there. */
  function holdAt(anchor?: { x: number; y: number }): (() => void) | null {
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

  function showSections(): void {
    const all = sections();
    all.forEach((section, at) => section.classList.toggle('dotab-viewer__away', mode === 'one' && at !== current));
  }

  // --- Drawing the pages in view.
  let queue: number[] = [];
  let busy = false;
  let settle: number | undefined;
  let gone = false;

  function giveBack(leaf: Leaf): void {
    // An emptied canvas gives its memory back at once, not when it is collected.
    if (leaf.canvas) leaf.canvas.width = leaf.canvas.height = 0;
    leaf.box.replaceChildren();
    leaf.canvas = null;
    leaf.drawn = 0;
  }
  const sharp = (at: number): number => sharpness(sizes[at]!, scale, view.devicePixelRatio || 1, maxPixels);

  /** What is in view decides: the pages to draw, those to give back, and the number in the bar. */
  function look(): void {
    if (source.kind === 'pages') {
      if (mode === 'all') current = pageInView(tops, room.scrollTop, room.clientHeight);
      const { draw, keep } = mode === 'one'
        ? { draw: [current], keep: new Set([current - 1, current, current + 1]) }
        : pagesToDraw(sizes, tops, scale, room.scrollTop, room.clientHeight || 1);
      leaves.forEach((leaf, at) => { if (!keep.has(at) && leaf.drawn) giveBack(leaf); });
      queue = draw.filter((at) => leaves[at]!.drawn !== sharp(at));
      if (settle === undefined) drawNext();
    } else {
      if (mode === 'all') current = sectionInView();
      ready?.done({ pages: turnable() });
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
    if (busy || gone || source.kind !== 'pages') return;
    const at = queue.shift();
    if (at === undefined) return;
    busy = true;
    const wanted = sharp(at);
    Promise.resolve().then(() => source.draw(at, wanted)).then((drawing) => {
      if (gone) return;
      put(at, wanted, drawing);
      ready?.done({ pages: count });
      ready = null;
    }).catch((error: unknown) => {
      if (gone) return;
      if (ready) {
        ready.failed(error);
        ready = null;
        return;
      }
      const leaf = leaves[at]!;
      giveBack(leaf);
      leaf.drawn = wanted;
      leaf.box.classList.add('dotab-viewer__page--failed');
      leaf.box.textContent = words.pageFailed;
    }).then(() => {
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
    giveBack(leaf);
    leaf.canvas = canvas;
    leaf.drawn = wanted;
    leaf.box.classList.remove('dotab-viewer__page--failed');
    leaf.box.append(canvas);
    if (source.text) {
      const layer = make('div', 'text', leaf.box);
      Promise.resolve(source.text(at, scale, layer)).catch(() => layer.remove());
    }
  }

  // --- What the person chooses.
  function changed(): void { options.onLook?.({ mode, zoom }); }

  function zoomTo(to: ViewerZoom, anchor?: { x: number; y: number }): void {
    zoom = typeof to === 'number' ? clampZoom(to, mode === 'one' ? undefined : most) : to;
    lay(anchor);
    changed();
  }

  /** One step of a gesture about a point: what stands is stretched at once, and laid out and drawn
      sharp when the gesture has ended. */
  let stretched = 1;
  function stretch(by: number, anchor: { x: number; y: number }): void {
    const to = clampZoom(scale * stretched * by, mode === 'one' ? undefined : most);
    if (source.kind === 'pages') {
      if (settle === undefined) queue = [];
      settleLater(() => {});
      zoomTo(to, anchor);
      return;
    }
    stretched = to / scale;
    const box = sheet.getBoundingClientRect();
    if (settle === undefined) sheet.style.transformOrigin = `${anchor.x - box.left}px ${anchor.y - box.top}px`;
    sheet.style.transform = `scale(${stretched})`;
    write(to);
    settleLater(() => {
      // The place under the pointer is read before the stretch goes, and found again after.
      const held = holdAt(anchor);
      stretched = 1;
      zoom = to;
      sheet.style.transform = '';
      source.element.style.zoom = String(to);
      scale = to;
      held?.();
      changed();
    });
  }
  function settleLater(act: () => void): void {
    view.clearTimeout(settle);
    settle = view.setTimeout(() => {
      settle = undefined;
      act();
      look();
    }, SETTLES);
  }
  teardown.push(() => {
    gone = true;
    view.clearTimeout(settle);
    leaves.forEach(giveBack);
  });

  function setMode(to: ViewerMode): void {
    if (to === mode || turnable() === 0) return;
    const at = current;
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
    chosen.textContent = `${Math.round(at * 100)}%`;
    chosen.selected = true;
  }
  /** The bar says what stands. */
  function tell(): void {
    const pages = turnable();
    places.hidden = pages === 0 || (source.kind === 'pages' && count === 1);
    single.hidden = places.hidden;
    if (!typing) field.value = String(current + 1);
    total.textContent = filled(words.ofPages, { count: source.kind === 'pages' ? count : pages });
    previous.disabled = current <= 0;
    next.disabled = current >= pages - 1;
    single.setAttribute('aria-pressed', String(mode === 'one'));
    out.disabled = scale <= clampZoom(0);
    into.disabled = scale >= clampZoom(Infinity, mode === 'one' ? undefined : most);
    const same = typeof zoom === 'number' ? null : choices.get(zoom);
    write(scale);
    menu.dataset.fits = same ? String(zoom) : '';
    menu.title = same ? `${words.zoom}: ${same.textContent}` : words.zoom;
  }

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
  let swipe: { x: number; y: number } | null = null;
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
    else if (command === 'in') zoomTo(scale * VIEWER_ZOOM_STEP);
    else if (command === 'out') zoomTo(scale / VIEWER_ZOOM_STEP);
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
      if (!(pressed in zooms)) return false;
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
    if (pressed in zooms) step(zooms[pressed]!);
    else if (Object.hasOwn(acts, pressed)) acts[pressed]!();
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
  const watch = new ResizeObserver(() => lay());
  watch.observe(room);
  teardown.push(() => {
    watch.disconnect();
    view.cancelAnimationFrame(due);
  });
  lay();
  return { ready: standing, do: step, look: () => ({ mode, zoom }), key };
}

// --- A video or sound -------------------------------------------------------------------------------

function mediaView(root: HTMLElement, source: MediaDocument, parts: Parts): Shown {
  const { page, words, bar, make, on, button, called, sign, teardown } = parts;
  const media = source.element;
  media.controls = false;
  media.autoplay = false;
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

  const ready = new Promise<{ pages: number }>((done, failed) => {
    if (media.readyState >= 1) done({ pages: 1 });
    on(media, 'loadedmetadata', () => done({ pages: 1 }));
    on(media, 'error', () => failed(media.error ?? new Error('the media could not be played')));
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
    const acts: Readonly<Record<string, () => void>> = {
      ' ': toggle, k: toggle, K: toggle, m: () => step('mute'), M: () => step('mute'), f: whole, F: whole,
      ArrowLeft: () => step('back'), ArrowRight: () => step('forward'), ArrowUp: () => step('louder'), ArrowDown: () => step('quieter'),
      Home: () => seek(0), End: () => seek(long()),
    };
    if (!Object.hasOwn(acts, event.key)) return false;
    acts[event.key]!();
    return true;
  }
  return { ready, do: step, look: () => readViewerLook(null), key };
}
