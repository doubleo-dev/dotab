/**
 * A floating window: a `<dialog>` that stands over the page, is moved by its bar and resized from any edge
 * or corner, by a mouse, a finger or the keyboard. Plain functions over the element, with no React: a
 * page rendered on a server floats the dialogs it holds, and `FloatingWindow` is the component over it.
 */
import { FLOAT_EDGES, FLOAT_MIN_SIZE, isFloatPlace, keepFloatInside, moveFloat, resizeFloat, type FloatEdge, type FloatPlace, type FloatRect, type FloatSize } from './core/floating.ts';
import { DEFAULT_EXTRA_LABELS, type DotabExtraLabels } from './locales/labels.ts';

/** How a dialog floats. */
export interface FloatWindowOptions {
  /** The page behind it is out of reach until it closes, and Escape closes it. Without it both are in use at once. */
  readonly modal?: boolean;
  /** Where it stands until it is moved: the middle of the viewport, or its bottom-right corner. */
  readonly start?: 'centre' | 'corner';
  /** Its size until it is resized; without one it is as large as what it holds. */
  readonly size?: FloatSize | null;
  /** The smallest size it is resized to: 320 by 240 pixels. */
  readonly min?: FloatSize;
  /** Where a person left it before, as `onPlace` told it. What is no place counts as none; a size below the least is drawn at it. */
  readonly place?: FloatPlace | null;
  /** Told once a movement or a change of size has ended. */
  readonly onPlace?: (place: FloatPlace) => void;
  /** What the keyboard goes back to when it closes: what it was on as the window opened, unless another is named. */
  readonly opener?: Element | null;
  /** The words of its grip, in the program's language. */
  readonly labels?: Partial<Pick<DotabExtraLabels, 'floatGrip' | 'floatGripHint'>>;
}

/** An open floating window. */
export interface FloatWindowHandle {
  /** Where it was left, or `null` while it stands where it opened. */
  readonly place: FloatPlace | null;
  /** Puts it somewhere, or back where it opened; `onPlace` is not told. */
  readonly setPlace: (place: FloatPlace | null) => void;
  /** Gives the grip its words anew, as when the program's language changes. */
  readonly setLabels: (labels: FloatWindowOptions['labels']) => void;
  /** Takes away what `floatWindow` added; the dialog stays open. A dialog that closes does this by itself. */
  readonly stop: () => void;
}

/** What moves a floating window: its bar, the title of a `dotab-dialog`, or a heading with a look of its own. */
const BARS = '.dotab-float__bar, .dotab-dialog__title, [data-float-bar]';
/** What stays itself inside a bar. */
const CONTROLS = 'button, a, input, textarea, select, option, label, summary, audio, video, [contenteditable], [draggable="true"], [tabindex]:not([tabindex="-1"]), '
  + ['button', 'link', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton', 'combobox', 'textbox', 'tab', 'menuitem', 'option'].map((role) => `[role="${role}"]`).join(', ');
/** The same threshold as the desk's collapse: at or below it a window is full width and stays where it is. */
const NARROW = '(max-width: 767px)';
/** How far one press of an arrow key moves or resizes. */
const KEY_STEP = 16;
/** Above the desk, below its menus (40). */
const LOWEST_LAYER = 30;
const LAYERS = 10;
/** What a window that was not placed leaves free of the viewport, both sides together (the sheet's own margin). */
const MARGIN = 32;

const floating = new WeakMap<HTMLDialogElement, FloatWindowHandle>();
/** The windows that are not modal, the one in front last. */
let order: HTMLDialogElement[] = [];

/** Whether a press on `target` is one of a control inside the bar, not of the bar. */
function holdsControl(bar: Element, target: Element): boolean {
  const control = target.closest(CONTROLS);
  return control !== null && control !== bar && bar.contains(control);
}

function layer(): void {
  order.forEach((dialog, index) => {
    dialog.style.zIndex = String(LOWEST_LAYER + Math.max(0, LAYERS - order.length + index));
  });
}

function viewportSize(): FloatSize {
  return { width: document.documentElement.clientWidth, height: window.innerHeight };
}

/**
 * Opens `dialog` as a floating window and answers its handle; a dialog that floats already keeps the one
 * it has. It closes as any dialog does (`dialog.close()`, a form of `method="dialog"`, Escape when modal),
 * and what was added to it goes with it. What it holds scrolls in an element of its own
 * (`dotab-float__body`), never in the dialog itself, whose handles reach over its edge.
 */
export function floatWindow(dialog: HTMLDialogElement, options: FloatWindowOptions = {}): FloatWindowHandle {
  const { modal = false, start = 'centre', size = null, min = FLOAT_MIN_SIZE, onPlace } = options;
  const already = floating.get(dialog);
  // The one it has serves a dialog that stands open as it is asked to: not one closed a moment ago, whose
  // close is not told yet, nor one that was taken out of the page and put back, which is modal no more.
  if (already !== undefined && dialog.open && dialog.matches(':modal') === modal) return already;
  already?.stop();
  const opener = options.opener === undefined ? document.activeElement : options.opener;
  let place = isFloatPlace(options.place) ? options.place : null;
  /** Ends the drag under way and tells its place. */
  let endDrag: (() => void) | null = null;
  const added = new AbortController();
  const { signal } = added;
  const media = window.matchMedia(NARROW);

  const rectNow = (): FloatRect => {
    const { left, top, width, height } = dialog.getBoundingClientRect();
    return { x: left, y: top, width, height };
  };

  /** Draws the window where it was left, inside the viewport as it is now; what was left stays as it was. */
  function draw(): void {
    const { style } = dialog;
    const viewport = viewportSize();
    // Anchored in the middle or a corner it keeps its margin: as high as the page, its bar would leave it.
    const free = place === null ? MARGIN : 0;
    let width = place?.width ?? size?.width ?? null;
    let height = place?.height ?? size?.height ?? null;
    if ((width !== null && width < min.width) || (height !== null && height < min.height)) {
      // Below the least size only as far as what it holds is smaller.
      style.width = '';
      style.height = '';
      const own = rectNow();
      if (width !== null) width = Math.max(width, Math.min(min.width, own.width));
      if (height !== null) height = Math.max(height, Math.min(min.height, own.height));
    }
    style.width = media.matches || width === null ? '' : `${Math.min(width, viewport.width - free)}px`;
    style.height = height === null ? '' : `${Math.min(height, viewport.height - free)}px`;
    // A size that was chosen may take the whole viewport; one by content leaves a margin (the sheet's).
    style.maxWidth = !media.matches && width !== null ? 'none' : '';
    style.maxHeight = height !== null ? 'none' : '';
    dialog.toggleAttribute('data-float-placed', place !== null);
    style.left = '';
    style.top = '';
    if (place === null) return;
    const { x, y } = keepFloatInside({ ...rectNow(), x: place.x, y: place.y }, viewport);
    style.left = media.matches ? '0' : `${x}px`;
    style.top = `${y}px`;
  }

  /** The place that `rect` is, with a size only where one was chosen, now or before. */
  function placeOf(rect: FloatRect, edge: FloatEdge | null): FloatPlace {
    const across = edge !== null && /[ew]/.test(edge);
    const down = edge !== null && /[ns]/.test(edge);
    return { x: rect.x, y: rect.y, width: across ? rect.width : place?.width ?? null, height: down ? rect.height : place?.height ?? null };
  }

  function drag(event: PointerEvent, holder: Element, edge: FloatEdge | null): void {
    event.preventDefault();
    // One at a time: a second finger moves nothing.
    if (endDrag !== null) return;
    const began = rectNow();
    const before = place;
    const ended = new AbortController();
    const listening = { signal: AbortSignal.any([signal, ended.signal]) };
    // Held by the element pressed: a frame inside the window or the page cannot take the movement away.
    holder.setPointerCapture(event.pointerId);
    const mine = (one: Event) => (one as PointerEvent).pointerId === event.pointerId;
    holder.addEventListener('pointermove', (one) => {
      if (!mine(one)) return;
      const { clientX, clientY, buttons } = one as PointerEvent;
      // Let go where nobody told the page: the next movement without a button ends it.
      if (buttons === 0) {
        holder.releasePointerCapture(event.pointerId);
        return;
      }
      const dx = clientX - event.clientX;
      const dy = clientY - event.clientY;
      if (place === before && dx === 0 && dy === 0) return;
      place = placeOf(edge === null ? moveFloat(began, dx, dy, viewportSize()) : resizeFloat(began, edge, dx, dy, viewportSize(), min), edge);
      draw();
    }, listening);
    endDrag = () => {
      endDrag = null;
      ended.abort();
      if (place !== null && place !== before) onPlace?.(place);
    };
    // Fired however the hold ends: the release, a cancel, or the element gone.
    holder.addEventListener('lostpointercapture', (one) => {
      if (mine(one)) endDrag?.();
    }, listening);
  }

  const parts: HTMLElement[] = FLOAT_EDGES.filter((edge) => edge !== 'se').map((edge) => {
    const handle = document.createElement('div');
    handle.className = `dotab-float__edge dotab-float__edge--${edge}`;
    handle.setAttribute('aria-hidden', 'true');
    handle.addEventListener('pointerdown', (event) => {
      if (event.button === 0) drag(event, handle, edge);
    });
    return handle;
  });
  const grip = document.createElement('button');
  grip.type = 'button';
  grip.className = 'dotab-float__grip';
  function setLabels(labels: FloatWindowOptions['labels']): void {
    const words = { ...DEFAULT_EXTRA_LABELS, ...labels };
    grip.setAttribute('aria-label', words.floatGrip);
    grip.title = words.floatGripHint;
  }
  setLabels(options.labels);
  grip.addEventListener('pointerdown', (event) => {
    if (event.button === 0) drag(event, grip, 'se');
  });
  grip.addEventListener('keydown', (event) => {
    const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, readonly [number, number]>)[event.key];
    if (step === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    const [dx, dy] = [step[0] * KEY_STEP, step[1] * KEY_STEP];
    const edge = event.shiftKey ? (dx !== 0 ? 'e' : 's') : null;
    place = placeOf(edge === null ? moveFloat(rectNow(), dx, dy, viewportSize()) : resizeFloat(rectNow(), edge, dx, dy, viewportSize(), min), edge);
    draw();
    onPlace?.(place);
  });
  parts.push(grip);

  dialog.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || media.matches || !(event.target instanceof Element)) return;
    const bar = event.target.closest(BARS);
    if (bar !== null && dialog.contains(bar) && !holdsControl(bar, event.target)) drag(event, bar, null);
  }, { signal });

  function toFront(): void {
    if (modal || order.at(-1) === dialog) return;
    order = [...order.filter((one) => one !== dialog), dialog];
    layer();
  }
  dialog.addEventListener('pointerdown', toFront, { signal, capture: true });
  dialog.addEventListener('focusin', toFront, { signal });

  // One taken out of the page without being closed is told nothing; its size, gone, tells it.
  const redraw = () => { if (dialog.isConnected) draw(); else handle.stop(); };
  const grown = new ResizeObserver(redraw);
  const handle: FloatWindowHandle = {
    get place() { return place; },
    setPlace(next) {
      place = isFloatPlace(next) ? next : null;
      draw();
    },
    setLabels,
    stop() {
      if (floating.get(dialog) !== handle) return;
      endDrag?.();
      floating.delete(dialog);
      added.abort();
      grown.disconnect();
      for (const part of parts) part.remove();
      dialog.classList.remove('dotab-float', 'dotab-float--corner');
      dialog.removeAttribute('data-float-placed');
      for (const name of ['width', 'height', 'max-width', 'max-height', 'left', 'top', 'z-index']) dialog.style.removeProperty(name);
      order = order.filter((one) => one !== dialog);
      layer();
    },
  };

  // Told a task after it closed: one opened again meanwhile floats on.
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    // A modal one gives the keyboard back by itself; one beside the page leaves it nowhere.
    const lost = document.activeElement === null || document.activeElement === document.body || dialog.contains(document.activeElement);
    handle.stop();
    if (lost && opener instanceof HTMLElement && opener !== document.body && opener.isConnected) opener.focus({ preventScroll: true });
  }, { signal });
  window.addEventListener('resize', redraw, { signal });
  media.addEventListener('change', redraw, { signal });

  floating.set(dialog, handle);
  dialog.classList.add('dotab-float');
  dialog.classList.toggle('dotab-float--corner', start === 'corner');
  if (dialog.open && dialog.matches(':modal') !== modal) {
    if (modal) dialog.removeAttribute('open');
    else dialog.close();
  }
  // `show()` would take the keyboard from the page; a window beside the page leaves it where it is.
  if (!dialog.open) {
    if (modal) dialog.showModal();
    else dialog.setAttribute('open', '');
  }
  // After it opened: the first focus is the program's first control, or the window itself, never the grip.
  dialog.append(...parts);
  draw();
  toFront();
  grown.observe(dialog);
  return handle;
}
