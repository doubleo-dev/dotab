import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type DragEvent as ReactDragEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

import type { LinkGroup, TabRecord } from '../core/session.ts';
import { tabFullName, tabTitle } from '../core/tabTitle.ts';
import { DEFAULT_EXTRA_LABELS, DEFAULT_LABELS, formatLabel, type DotabExtraLabels, type DotabLabels } from '../locales/labels.ts';
import { DEFAULT_DRAG_SCOPE, dragTypes, useDotabSettings } from './context.tsx';
import { DeskMenu, type DeskMenuItem } from './DeskMenu.tsx';
import { paletteSlot, tabElementIds, tabGlyph, tabNameOf, type TabTypeDefinition } from './types.ts';

/**
 * A dragged tab as its payload carries it: the window it left and its id. `null` for a payload
 * of another kind, or of another desk (whose type differs, so nothing is read).
 */
export function readTabDrag(
  dataTransfer: Pick<DataTransfer, 'getData'>,
  type: string,
): { readonly tabId: string; readonly fromWindowId: string } | null {
  const raw = dataTransfer.getData(type);
  if (!raw) return null;
  try {
    const payload: unknown = JSON.parse(raw);
    if (!Array.isArray(payload) || payload.length !== 2) return null;
    const [fromWindowId, tabId] = payload as readonly unknown[];
    return typeof fromWindowId === 'string' && typeof tabId === 'string' ? { fromWindowId, tabId } : null;
  } catch {
    return null;
  }
}

/** A dragged tab's payload: the window it leaves and its id, as JSON, so an id may hold any character. */
export function tabDragPayload(fromWindowId: string, tabId: string): string {
  return JSON.stringify([fromWindowId, tabId]);
}

/**
 * What a tab strip takes: its window's tab ids, the records and groups to draw them from, and a
 * callback for each thing a person does to a tab.
 */
export interface TabStripProps {
  readonly windowId: string;
  readonly tabIds: readonly string[];
  readonly activeTabId: string | null;
  /** All open tab records: the strip resolves its own ids against them. */
  readonly tabs: readonly TabRecord[];
  readonly linkGroups: readonly LinkGroup[];
  /** The registry's definition of a type id, for a tab's title and glyph. */
  readonly typeOf: (typeId: string) => TabTypeDefinition | undefined;
  readonly onFocusTab: (tabId: string) => void;
  readonly onCloseTab: (tabId: string) => void;
  /** A tab dropped at `index` in this strip: a reorder when it came from this window, a move otherwise. */
  readonly onDropTab: (tabId: string, fromWindowId: string, index: number) => void;
  /** The trailing "+": the launcher widget, handed in so this strip stays free of session logic. */
  readonly launcher?: ReactNode;
  /** The desk's words; the ones added since the first set may be left out (English). */
  readonly labels?: DotabLabels & Partial<DotabExtraLabels>;
  readonly dragScope?: string;
  /** The window's name ("Window 2"): the strip is named after it for a screen reader. */
  readonly windowName?: string;
  /** The desk's prefix of element ids, which a tab and its body share (`tabElementIds`). */
  readonly idPrefix?: string;
  /**
   * The entries of a tab's menu, which the pointer's other button, Shift+F10 and the Menu key open
   * on it. Without it a tab has no menu and the browser's own is left alone.
   */
  readonly tabMenu?: (tabId: string) => readonly DeskMenuItem[];
  /** Whether a tab has an address to copy: the tab then carries a button for it. */
  readonly hasAddress?: (tabId: string) => boolean;
  readonly onCopyAddress?: (tabId: string) => void;
  /** The tab whose address was just copied: its button says so for a moment. */
  readonly copiedTabId?: string | null;
  /**
   * Asked when the keyboard's tab closes and the strip holds no other to give it to (Delete on a
   * window's last tab): the desk then puts the keyboard where its focus now is.
   */
  readonly onKeyboardLeft?: () => void;
  /**
   * The strip stands in a narrow heading: while its tabs do not fit with their glyphs it draws their
   * names alone.
   */
  readonly narrow?: boolean;
  /** As `narrow`: the name it had when only the strip of a collapsed desk was. */
  readonly collapsed?: boolean;
}

/** What the strip knows of its own scroll: whether its tabs do not fit, and whether it stands at an end. */
interface StripScroll {
  readonly overflows: boolean;
  readonly atStart: boolean;
  readonly atEnd: boolean;
  /** The strip of a narrow heading whose tabs do not fit with their glyphs: it draws none. */
  readonly namesAlone: boolean;
  /** The strip of a narrow heading without room for the button that copies an address on all its tabs: none has it. */
  readonly noCopy: boolean;
}

const FITS: StripScroll = { overflows: false, atStart: true, atEnd: true, namesAlone: false, noCopy: false };
const NAMES_ALONE = 'dotab-tab-strip--names-alone';
const NO_COPY = 'dotab-tab-strip--no-copy';
const IN_FRONT = 'dotab-tab-strip__tab--active';

/** The mouse's middle button, as `MouseEvent.button` numbers it. */
const MIDDLE_BUTTON = 1;

/**
 * Keeps the browser's own use of the middle button off a tab: the press would start its
 * autoscroll, and on Linux the release would paste the selection into the field with the focus.
 */
function preventMiddleDefault(event: ReactMouseEvent) {
  if (event.button === MIDDLE_BUTTON) event.preventDefault();
}

/**
 * How long, in milliseconds, after it came to stand where it is, a button that copies an address takes no
 * press of a pointer: the time within which two presses are a double one. A system set to a longer one
 * counts the second itself (the press's `detail`).
 */
const DOUBLE_PRESS = 500;

/** How much of the strip's width a press of a scroll button moves it by. */
const SCROLL_STEP = 0.8;

/**
 * One window's tab strip: a tab per id carrying the type glyph, the title and a close control, on
 * its link group's colour when it is in one, or with a dot of it after the title where the settings
 * ask for that sign (the group's name is in its tooltip and in its description for a screen
 * reader); HTML5 drag-and-drop to reorder within the strip and to move between windows; and the
 * trailing launcher slot.
 *
 * A name past 28 characters' width is cut with an ellipsis; in a full strip a longer one than
 * `--dotab-tab-name-floor` is cut down to that and no further, and every tab carries its whole
 * name as its tooltip. When the tabs do not fit even so the strip scrolls: a button at each end
 * scrolls it back and on (the wheel does too), and a button lists every tab of the window, with
 * their count, to bring one to the front. In a narrow heading a strip whose tabs would not fit with
 * their glyphs, whichever of them is in front, draws the names alone, and scrolls if even those do
 * not fit. The "+" stands outside the scrolling part, always in view, and the tab that comes to the
 * front is scrolled into view.
 *
 * From the keyboard the strip is one stop of the Tab order, as the WAI-ARIA tabs pattern has it:
 * the tab in front takes the focus, Left and Right move it along the strip (Home and End to its
 * ends), Enter or Space brings the tab holding it to the front, and Delete closes it. A tab names
 * its body (`aria-controls`), and the strip is named after its window. A tab's menu (`tabMenu`)
 * opens at the pointer by its other button, and at the tab by Shift+F10 or the Menu key.
 *
 * The mouse's middle button pressed and released on one tab closes that tab, as its close control
 * does, without bringing it to the front first.
 *
 * Presentation only: every mutation is a callback the session hook hands down; the local state is
 * the drop-target highlight, the strip's scroll, the tab the keyboard is on and which menu is open.
 */
export function TabStrip(props: TabStripProps) {
  const labels = { ...DEFAULT_LABELS, ...DEFAULT_EXTRA_LABELS, ...props.labels };
  const dragType = dragTypes(props.dragScope ?? DEFAULT_DRAG_SCOPE).tab;
  const { sign, palette } = useDotabSettings().linkGroups;
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [scroll, setScroll] = useState<StripScroll>(FITS);
  const [listOpen, setListOpen] = useState<DOMRect | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLButtonElement | null>(null);
  // The tab the keyboard stands on when it is not the one in front, and one to take the focus
  // once it is drawn (the neighbour of a tab closed by Delete).
  const [roving, setRoving] = useState<string | null>(null);
  const focusNext = useRef<string | null>(null);
  // The tab whose menu is open, and where it opened.
  const [tabMenuAt, setTabMenuAt] = useState<{ readonly tabId: string; readonly anchor: { left: number; top: number; right: number; bottom: number } } | null>(null);

  /** What each tab of the strip is drawn from. */
  const entries = props.tabIds.flatMap((tabId) => {
    const tab = props.tabs.find((record) => record.id === tabId);
    // A strip id without a record means the tree and the tab list disagree; draw nothing for it
    // rather than crash the window.
    if (!tab) return [];
    const definition = props.typeOf(tab.typeId);
    const typeTitle = definition ? definition.title : tab.typeId;
    const title = tabTitle(tab, typeTitle, tabNameOf(definition, tab));
    return [{
      tabId,
      title,
      // Every tab its whole name: one named after what it shows says its kind first, once.
      tooltip: tabFullName(title, typeTitle),
      glyph: tabGlyph(definition),
      addressed: props.hasAddress?.(tabId) === true,
      group: props.linkGroups.find((candidate) => candidate.members.includes(tabId)) ?? null,
    }];
  });

  const addressed = entries.some((entry) => entry.addressed);

  // The tab in front, brought wholly into view within the strip alone: nothing around it (the
  // plane, the page) is scrolled for it. Read through a ref, so the observer below always finds
  // the tab in front now.
  const activeRef = useRef(props.activeTabId);
  useLayoutEffect(() => {
    activeRef.current = props.activeTabId;
  });
  const revealActive = useCallback(() => {
    const strip = stripRef.current;
    const activeTabId = activeRef.current;
    if (strip === null || activeTabId === null) return;
    const tab = ([...strip.children] as HTMLElement[]).find((child) => child.dataset.tabId === activeTabId);
    if (tab === undefined) return;
    const box = strip.getBoundingClientRect();
    const rect = tab.getBoundingClientRect();
    if (rect.left < box.left) strip.scrollLeft -= box.left - rect.left;
    else if (rect.right > box.right) strip.scrollLeft += rect.right - box.right;
  }, []);

  // What the strip of a narrow heading has room for, `null` in any other: the glyphs, and all its
  // tabs at once.
  const roomRef = useRef<{ readonly namesAlone: boolean; readonly overflows: boolean; readonly noCopy: boolean } | null>(null);
  // The tab in front as the strip last stood: when its own width changes (it is given its name, or
  // its type comes late) it is brought into view again, but only if it was wholly in view before:
  // a strip scrolled away from it since is left where the person put it.
  const frontRef = useRef<{ readonly tabId: string; readonly width: number; readonly inView: boolean } | null>(null);
  const keepFrontInView = useCallback(() => {
    const strip = stripRef.current;
    const tabId = activeRef.current;
    const tab = ([...(strip?.children ?? [])] as HTMLElement[]).find((child) => child.dataset.tabId === tabId);
    if (strip === null || tabId === null || tab === undefined) {
      frontRef.current = null;
      return;
    }
    const { width } = tab.getBoundingClientRect();
    const last = frontRef.current;
    if (last !== null && last.tabId === tabId && last.inView && Math.abs(last.width - width) > 0.1) revealActive();
    const box = strip.getBoundingClientRect();
    const rect = tab.getBoundingClientRect();
    frontRef.current = { tabId, width, inView: rect.left >= box.left - 1 && rect.right <= box.right + 1 };
  }, [revealActive]);
  // Where each button that copies an address stands, and since when. One comes under a pointer that pressed
  // something else (a name, a close mark, a row of a list) as tabs open, close, take their names or scroll.
  const copiesStand = useRef<ReadonlyMap<string, { readonly place: string; readonly at: number }>>(new Map());
  const trackCopies = useCallback(() => {
    const next = new Map<string, { readonly place: string; readonly at: number }>();
    for (const button of stripRef.current?.querySelectorAll('.dotab-tab-strip__copy') ?? []) {
      const { tabId } = (button.parentElement as HTMLElement).dataset;
      const { left, top } = button.getBoundingClientRect();
      const place = `${Math.round(left)} ${Math.round(top)}`;
      const known = copiesStand.current.get(tabId!);
      next.set(tabId!, known?.place === place ? known : { place, at: performance.now() });
    }
    copiesStand.current = next;
  }, []);
  // Where a finger went down whose tap the browser gave to a close mark.
  const closePress = useRef<number | null>(null);
  // The last press of the pointer anywhere, and the first of the series the browser counts it in.
  const pressed = useRef({ at: 0, first: 0, slip: false });
  useEffect(() => {
    if (!addressed) return;
    let before = { at: -Infinity, x: 0, y: 0, onClose: false };
    const onPress = (event: MouseEvent) => {
      const onClose = event.target instanceof Element && event.target.closest('.dotab-tab-strip__close') !== null;
      const again = event.timeStamp - before.at < DOUBLE_PRESS && Math.hypot(event.clientX - before.x, event.clientY - before.y) < 8;
      // The second press of a double one, on a close mark that the first did not press: it came under the pointer.
      const slip = onClose && again && !before.onClose;
      pressed.current = { at: event.timeStamp, first: event.detail > 1 ? pressed.current.first : event.timeStamp, slip };
      // One refused is no press on the mark: a third quick one is the second's like.
      before = { at: event.timeStamp, x: event.clientX, y: event.clientY, onClose: onClose && !slip };
    };
    document.addEventListener('mousedown', onPress, true);
    return () => document.removeEventListener('mousedown', onPress, true);
  }, [addressed]);
  const measure = useCallback(() => {
    const strip = stripRef.current;
    if (strip === null) return;
    trackCopies();
    keepFrontInView();
    const { overflows, namesAlone, noCopy } = roomRef.current ?? { overflows: strip.scrollWidth > strip.clientWidth + 1, namesAlone: false, noCopy: false };
    const next = overflows
      ? { overflows, atStart: strip.scrollLeft <= 1, atEnd: strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1, namesAlone, noCopy }
      : { ...FITS, namesAlone, noCopy };
    setScroll((previous) => (previous.overflows === next.overflows && previous.atStart === next.atStart && previous.atEnd === next.atEnd && previous.namesAlone === next.namesAlone && previous.noCopy === next.noCopy ? previous : next));
  }, [keepFrontInView, trackCopies]);

  // Decided on the strip laid out as if nothing had been decided: every glyph drawn, and the
  // buttons of a full strip out of the row. The glyphs stay while there is room for every tab at
  // its least width and for the one that gains most in front to be there: so they hang on the tabs
  // and the row's width alone, neither on what the strip shows now nor on which tab is in front,
  // and a press on a tab never drops them or brings them back. Whether the names alone overflow is
  // asked of the tab in front as it is. The button that copies an address stands on every tab, and only
  // where the glyphs do and there is room for all of them: so it costs no glyph and no scrolling there. The strip is put back before the browser paints.
  const narrow = props.narrow ?? props.collapsed ?? false;
  const decideRoom = useCallback(() => {
    const strip = stripRef.current;
    if (strip === null) return;
    if (!narrow) {
      roomRef.current = null;
      return;
    }
    const bar = strip.parentElement as HTMLElement;
    const tabs = [...strip.children];
    const drawn = tabs.map((tab) => tab.className);
    const widths = (inFront: boolean) => {
      for (const tab of tabs) tab.classList.toggle(IN_FRONT, inFront);
      return tabs.map((tab) => tab.getBoundingClientRect().width);
    };
    // In fractions of a pixel, less what laying out many tabs may round: a strip a pixel too long
    // would move by it as another tab comes to the front.
    const tooLong = (width: number) => width > strip.getBoundingClientRect().width + 0.25;
    const { scrollLeft } = strip;
    const drawnStrip = strip.className;
    const longest = () => {
      const least = widths(false);
      const front = widths(true);
      return least.reduce((sum, width) => sum + width, Math.max(0, ...least.map((width, at) => front[at]! - width)));
    };
    bar.classList.add('dotab-tab-bar--measured');
    strip.classList.remove(NAMES_ALONE);
    strip.classList.toggle(NO_COPY, addressed);
    const namesAlone = tooLong(longest());
    strip.classList.toggle(NO_COPY, addressed && namesAlone);
    const noCopy = addressed && (namesAlone || tooLong(longest()));
    tabs.forEach((tab, at) => { tab.className = drawn[at]!; });
    strip.classList.toggle(NAMES_ALONE, namesAlone);
    const overflows = namesAlone && tooLong(tabs.reduce((sum, tab) => sum + tab.getBoundingClientRect().width, 0));
    strip.className = drawnStrip;
    // But for the button, which the next render draws as decided here: the tab in front is brought into
    // view before that, by the width it will have.
    strip.classList.toggle(NO_COPY, noCopy);
    bar.classList.remove('dotab-tab-bar--measured');
    if (strip.scrollLeft !== scrollLeft) strip.scrollLeft = scrollLeft;
    roomRef.current = { namesAlone, overflows, noCopy };
  }, [narrow, addressed]);

  // The room is decided again when what the tabs are drawn from changes, and when the row or a tab
  // changes its size (the window resized, a typeface come late); not at every scroll. A new width of
  // the row is drawn at once, in the frame that shows it. A tab's own is drawn in the next: drawn at
  // once it would resize the very tabs the observer is telling of, which a browser reports as an error.
  const drawnKey = narrow ? JSON.stringify([props.activeTabId, entries.map((entry) => [entry.tabId, entry.title.text, entry.glyph, entry.addressed, sign === 'dot' && entry.group !== null])]) : '';
  useLayoutEffect(decideRoom, [decideRoom, drawnKey]);
  useEffect(() => {
    const strip = stripRef.current;
    if (strip === null || typeof ResizeObserver === 'undefined') return;
    const bar = strip.parentElement as HTMLElement;
    const observer = new ResizeObserver((resized) => {
      decideRoom();
      if (resized.some((entry) => entry.target === bar)) flushSync(measure);
      else measure();
    });
    if (narrow) observer.observe(bar);
    for (const tab of strip.children) observer.observe(tab);
    return () => observer.disconnect();
  }, [narrow, decideRoom, measure, props.tabIds.join(' ')]);

  // Measured after every render (a tab came, went or was renamed) and whenever the strip resizes;
  // a strip whose width changed (the window resized, its buttons come or gone) shows its tab in
  // front again.
  useLayoutEffect(measure);
  useEffect(() => {
    const strip = stripRef.current;
    if (strip === null || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      measure();
      revealActive();
    });
    observer.observe(strip);
    return () => observer.disconnect();
  }, [measure, revealActive]);

  // The wheel scrolls a strip that does not fit sideways, as its buttons do.
  useEffect(() => {
    const strip = stripRef.current;
    if (strip === null) return;
    function onWheel(event: WheelEvent) {
      if (strip === null || strip.scrollWidth <= strip.clientWidth + 1 || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      event.preventDefault();
      strip.scrollLeft += event.deltaY;
    }
    strip.addEventListener('wheel', onWheel, { passive: false });
    return () => strip.removeEventListener('wheel', onWheel);
  }, []);

  // The tab that comes to the front is brought into view; so is the tab in front when a tab comes
  // or goes, and when the strip begins or stops overflowing, which its buttons narrow or widen it
  // for. Run once the buttons are drawn, so the room they take is already gone.
  const { activeTabId } = props;
  useLayoutEffect(revealActive, [activeTabId, props.tabIds.length, scroll.overflows, revealActive]);

  // The keyboard follows the tab in front whenever that changes.
  useEffect(() => {
    setRoving(null);
  }, [activeTabId]);

  // A menu whose anchor is gone (the list's button, once the strip fits; a tab, once it closes)
  // closes with it, and the keyboard it held (in the menu, or dropped to the page when the entry
  // it stood on went first) goes to the strip's tab in the Tab order.
  const tabIdsKey = props.tabIds.join(' ');
  useEffect(() => {
    const listGone = listOpen !== null && !scroll.overflows;
    const tabGone = tabMenuAt !== null && !props.tabIds.includes(tabMenuAt.tabId);
    if (!listGone && !tabGone) return;
    const focus = document.activeElement;
    const held = focus === null || focus === document.body || focus.closest(`.dotab-menu[data-menu="${listGone ? 'tabs' : 'tab'}"]`) !== null;
    if (listGone) setListOpen(null);
    if (tabGone) setTabMenuAt(null);
    if (held) focusNext.current = tabbable;
    // The anchors alone say when to look: the strip's overflow and its tabs.
  }, [scroll.overflows, tabIdsKey]);

  useLayoutEffect(() => {
    const wanted = focusNext.current;
    if (wanted === null) return;
    focusNext.current = null;
    tabElement(wanted)?.focus();
  });

  // The keyboard on a button of a full strip that goes with the last of its use (the window
  // widened): it goes to the strip's tab in the Tab order.
  const holding = typeof document === 'undefined' ? null : document.activeElement;
  const onButton = holding !== null && holding.matches('.dotab-tab-bar__list, .dotab-tab-bar__scroll') && holding.parentElement === stripRef.current?.parentElement;
  useLayoutEffect(() => {
    if (onButton && !holding.isConnected && tabbable !== null) tabElement(tabbable)?.focus();
  });

  // The keyboard on the button that copies an address, as the strip gives it up: it goes to the tab.
  const onCopy = holding !== null && holding.matches('.dotab-tab-strip__copy') && stripRef.current?.contains(holding) === true;
  useLayoutEffect(() => {
    if (onCopy && holding.isConnected && holding.getClientRects().length === 0) holding.closest<HTMLElement>('[role="tab"]')?.focus();
  });

  useLayoutEffect(trackCopies);

  /** Whether a press on the button of a tab is meant for it, and not the second of a double one on what stood there. */
  function isPressMeant(event: ReactMouseEvent, tabId: string): boolean {
    // The keyboard's press and a script's have no count.
    if (event.detail === 0) return true;
    const came = copiesStand.current.get(tabId)?.at ?? 0;
    return pressed.current.at - came >= DOUBLE_PRESS && !(event.detail === 2 && pressed.current.first < came);
  }

  function tabElement(tabId: string): HTMLElement | null {
    const strip = stripRef.current;
    if (strip === null) return null;
    return ([...strip.children] as HTMLElement[]).find((child) => child.dataset.tabId === tabId) ?? null;
  }

  /** Brings a tab into view within the strip, and nothing around it. */
  function reveal(tab: Element) {
    const strip = stripRef.current;
    if (strip === null) return;
    const box = strip.getBoundingClientRect();
    const rect = tab.getBoundingClientRect();
    if (rect.left < box.left) strip.scrollLeft -= box.left - rect.left;
    else if (rect.right > box.right) strip.scrollLeft += rect.right - box.right;
  }

  function moveTo(tabId: string | undefined) {
    if (tabId === undefined) return;
    setRoving(tabId);
    const tab = tabElement(tabId);
    if (tab !== null) {
      tab.focus();
      reveal(tab);
    }
  }

  function handleTabKeyDown(event: ReactKeyboardEvent<HTMLElement>, tabId: string) {
    // A key pressed in something a program put on the tab is that thing's.
    if (event.target !== event.currentTarget && !(event.target as HTMLElement).matches('.dotab-tab-strip__select, .dotab-tab-strip__copy, .dotab-tab-strip__close')) return;
    // Enter and Space on a button the keyboard stands on press that button.
    if (event.target !== event.currentTarget && (event.key === 'Enter' || event.key === ' ')) return;
    // With Alt, Ctrl or the command key a key is the browser's or the system's (Alt+Left is Back).
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const ids = entries.map((entry) => entry.tabId);
    const at = ids.indexOf(tabId);
    const step = (by: number) => ids[(at + by + ids.length) % ids.length];
    if (event.key === 'ArrowRight') moveTo(step(1));
    else if (event.key === 'ArrowLeft') moveTo(step(-1));
    else if (event.key === 'Home') moveTo(ids[0]);
    else if (event.key === 'End') moveTo(ids[ids.length - 1]);
    else if (event.key === 'Enter' || event.key === ' ') props.onFocusTab(tabId);
    else if ((event.key === 'F10' && event.shiftKey) || event.key === 'ContextMenu') {
      if (props.tabMenu === undefined) return;
      setTabMenuAt({ tabId, anchor: event.currentTarget.getBoundingClientRect() });
    }
    else if (event.key === 'Delete' && !event.shiftKey) {
      const neighbour = ids[at + 1] ?? ids[at - 1] ?? null;
      focusNext.current = neighbour;
      setRoving(neighbour);
      props.onCloseTab(tabId);
      // The window's last tab: its window may go with it, and the desk says where the keyboard goes.
      if (neighbour === null) props.onKeyboardLeft?.();
    } else return;
    event.preventDefault();
  }

  function scrollBy(direction: 1 | -1) {
    const strip = stripRef.current;
    if (strip === null) return;
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.scrollBy({ left: direction * strip.clientWidth * SCROLL_STEP, behavior: still ? 'auto' : 'smooth' });
  }

  function handleDragStart(event: ReactDragEvent, tabId: string) {
    event.dataTransfer.setData(dragType, tabDragPayload(props.windowId, tabId));
    event.dataTransfer.effectAllowed = 'move';
  }

  function handleDragOver(event: ReactDragEvent, index: number) {
    if (!event.dataTransfer.types.includes(dragType)) return;
    event.preventDefault();
    event.stopPropagation();
    setDropIndex(index);
  }

  function handleDrop(event: ReactDragEvent, index: number) {
    setDropIndex(null);
    const payload = readTabDrag(event.dataTransfer, dragType);
    if (!payload) return;
    event.preventDefault();
    event.stopPropagation();
    props.onDropTab(payload.tabId, payload.fromWindowId, index);
  }

  // The words of a linked tab's group, for its tooltip and its description: the colour is never alone.
  const groupSaid = (group: LinkGroup) => `${labels.linkGroup}: ${group.name}`;
  const stripId = useId();
  const groupSaidId = (tabId: string) => tabElementIds(`${stripId}group-`, tabId).tab;
  const listLabel = formatLabel(labels.tabList, { count: entries.length });
  // The one tab of the strip in the Tab order: the one the keyboard is on, else the one in front.
  const tabbable = entries.some((entry) => entry.tabId === roving)
    ? roving
    : entries.some((entry) => entry.tabId === props.activeTabId) ? props.activeTabId : entries[0]?.tabId ?? null;

  return (
    // Dropped on the bar beyond the last tab, a tab goes to the strip's end.
    <div
      className="dotab-tab-bar"
      onDragOver={(event) => handleDragOver(event, props.tabIds.length)}
      onDrop={(event) => handleDrop(event, props.tabIds.length)}
      onDragLeave={() => setDropIndex(null)}
    >
      {scroll.overflows && (
        <button
          type="button"
          className="dotab-tab-bar__scroll dotab-tab-bar__scroll--start"
          aria-hidden="true"
          tabIndex={-1}
          title={labels.scrollTabsStart}
          disabled={scroll.atStart}
          onClick={() => scrollBy(-1)}
        >
          ‹
        </button>
      )}
      <div
        ref={stripRef}
        className={`dotab-tab-strip${scroll.namesAlone ? ` ${NAMES_ALONE}` : ''}${scroll.noCopy ? ` ${NO_COPY}` : ''}`}
        role="tablist"
        // A scroller is a Tab stop of its own in some browsers (Firefox): one that scrolls is taken
        // out of the order, which its roving tab and the buttons beside it keep. One that fits is left be.
        tabIndex={scroll.overflows ? -1 : undefined}
        aria-label={props.windowName === undefined ? undefined : formatLabel(labels.tabsOf, { window: props.windowName })}
        onScroll={measure}
        onDragOver={(event) => handleDragOver(event, props.tabIds.length)}
        onDrop={(event) => handleDrop(event, props.tabIds.length)}
      >
        {entries.map(({ tabId, title, tooltip, glyph, addressed, group }, index) => {
          const slot = group === null ? undefined : paletteSlot(group.paletteIndex, palette.length);
          const active = tabId === props.activeTabId;
          const ids = props.idPrefix === undefined ? null : tabElementIds(props.idPrefix, tabId);
          return (
            <div
              key={tabId}
              role="tab"
              aria-selected={active}
              // Its name alone, not the button's with it.
              aria-label={addressed ? title.text : undefined}
              aria-describedby={group === null ? undefined : groupSaidId(tabId)}
              id={ids?.tab}
              aria-controls={ids?.body}
              tabIndex={tabId === tabbable ? 0 : -1}
              data-tab-id={tabId}
              data-link-slot={slot}
              onKeyDown={(event) => handleTabKeyDown(event, tabId)}
              // The tab the keyboard is on is the strip's stop, however it came there (a menu, a move).
              onFocus={() => {
                if (roving !== tabId) setRoving(tabId);
              }}
              onMouseDown={preventMiddleDefault}
              onMouseUp={preventMiddleDefault}
              // Fired on the tab only when the button went down and came up on it, its close
              // control included, whose own `click` is the main button's alone.
              onAuxClick={(event) => {
                if (event.button !== MIDDLE_BUTTON) return;
                event.preventDefault();
                props.onCloseTab(tabId);
              }}
              onContextMenu={(event) => {
                if (props.tabMenu === undefined) return;
                event.preventDefault();
                setTabMenuAt({ tabId, anchor: { left: event.clientX, top: event.clientY, right: event.clientX, bottom: event.clientY } });
              }}
              className={[
                'dotab-tab-strip__tab',
                active ? 'dotab-tab-strip__tab--active' : '',
                group === null ? '' : sign === 'dot' ? 'dotab-tab-strip__tab--dotted' : 'dotab-tab-strip__tab--linked',
                dropIndex === index ? 'dotab-tab-strip__tab--drop-target' : '',
              ].filter(Boolean).join(' ')}
              draggable
              onDragStart={(event) => handleDragStart(event, tabId)}
              onDragOver={(event) => handleDragOver(event, index)}
              onDrop={(event) => handleDrop(event, index)}
            >
              {/* The tab itself takes the keyboard: its two buttons are for the pointer, and the
                  focus a press gives the first goes on to the tab. */}
              <button
                type="button"
                className="dotab-tab-strip__select"
                tabIndex={-1}
                title={group === null ? tooltip : `${tooltip} (${groupSaid(group)})`}
                onClick={(event) => {
                  props.onFocusTab(tabId);
                  (event.currentTarget.parentElement as HTMLElement).focus();
                }}
              >
                {glyph !== '' && <span className="dotab-tab-strip__glyph" aria-hidden="true">{glyph}</span>}
                {/* The text again as an attribute: the sheet measures the name's room with it, at its most and at its least. */}
                <span className="dotab-tab-strip__room" data-text={title.text}>
                  <span className="dotab-tab-strip__plain" data-text={title.text} aria-hidden="true" />
                  <span className={`dotab-tab-strip__title${title.named ? ' dotab-tab-strip__title--name' : ''}`}>{title.text}</span>
                </span>
                {slot !== undefined && sign === 'dot' && <span className={`dotab-link-badge dotab-link-badge--${slot}`} aria-hidden="true" />}
              </button>
              {/* The keyboard comes to it from its tab: the one the arrows are on is the strip's stop, its button the next. */}
              {addressed && (
                <button
                  type="button"
                  className={`dotab-tab-strip__copy${props.copiedTabId === tabId ? ' dotab-tab-strip__copy--done' : ''}`}
                  aria-label={formatLabel(labels.copyAddressOf, { tab: title.text })}
                  title={props.copiedTabId === tabId ? labels.addressCopied : labels.copyAddress}
                  tabIndex={tabId === tabbable ? 0 : -1}
                  onClick={(event) => {
                    if (isPressMeant(event, tabId)) props.onCopyAddress?.(tabId);
                  }}
                >
                  {/* The box of either mark is its drawing's own, line and all, so that the sheet's gaps are what is seen. */}
                  <svg className="dotab-tab-strip__copy-mark" viewBox="0 0 11.3 12.8" aria-hidden="true">
                    <path d={props.copiedTabId === tabId ? 'M1.2 6.9l3.1 3.1L10.1 3.6' : 'M3.15 3.65h7.5v8.5h-7.5zM.65 9.15V.65h7.5'} />
                  </svg>
                </button>
              )}
              <button
                type="button"
                className="dotab-tab-strip__close"
                tabIndex={-1}
                aria-hidden="true"
                aria-label={labels.closeTab}
                title={labels.closeTab}
                // Where the finger really was: a browser may give a tap beside a mark to that mark.
                onPointerDown={(event) => { closePress.current = event.pointerType === 'touch' ? event.clientX : null; }}
                onClick={(event) => {
                  event.stopPropagation();
                  const copyButton = event.currentTarget.previousElementSibling;
                  const at = event.detail > 0 ? closePress.current : null;
                  closePress.current = null;
                  if (event.detail > 0 && pressed.current.slip) return;
                  // Beside its tab the finger was on the next one's name.
                  const next = event.currentTarget.parentElement!.nextElementSibling as HTMLElement | null;
                  if (at !== null && next !== null && at >= next.getBoundingClientRect().left) {
                    props.onFocusTab(next.dataset.tabId!);
                    return;
                  }
                  if (at !== null && copyButton?.matches('.dotab-tab-strip__copy') === true && copyButton.getClientRects().length > 0 && at < copyButton.getBoundingClientRect().right) {
                    if (isPressMeant(event, tabId)) props.onCopyAddress?.(tabId);
                    return;
                  }
                  props.onCloseTab(tabId);
                }}
              >
                <svg className="dotab-tab-strip__close-mark" viewBox="0 0 5.8 5.8" aria-hidden="true">
                  <path d="M.55.55l4.7 4.7M5.25.55L.55 5.25" />
                </svg>
              </button>
            </div>
          );
        })}
      </div>
      {/* What describes the linked tabs, unseen and beside the strip: said after a tab's name, and part
          neither of that name, which names the tab's body too, nor of the tab's text. */}
      {entries.map(({ tabId, group }) => group && <span key={tabId} id={groupSaidId(tabId)} hidden>{groupSaid(group)}</span>)}
      {scroll.overflows && (
        <>
          <button
            type="button"
            className="dotab-tab-bar__scroll dotab-tab-bar__scroll--end"
            aria-hidden="true"
            tabIndex={-1}
            title={labels.scrollTabsEnd}
            disabled={scroll.atEnd}
            onClick={() => scrollBy(1)}
          >
            ›
          </button>
          <button
            ref={listRef}
            type="button"
            className="dotab-tab-bar__list"
            aria-haspopup="menu"
            aria-expanded={listOpen !== null}
            aria-label={listLabel}
            title={listLabel}
            onClick={(event) => setListOpen(listOpen === null ? event.currentTarget.getBoundingClientRect() : null)}
          >
            <span aria-hidden="true">▾</span>
            <span className="dotab-tab-bar__count">{entries.length}</span>
          </button>
        </>
      )}
      {props.launcher}
      {tabMenuAt !== null && props.tabMenu !== undefined && entries.some((entry) => entry.tabId === tabMenuAt.tabId) && (
        <DeskMenu
          kind="tab"
          label={formatLabel(labels.tabMenu, { tab: entries.find((entry) => entry.tabId === tabMenuAt.tabId)!.title.text })}
          anchor={tabMenuAt.anchor}
          items={props.tabMenu(tabMenuAt.tabId)}
          onClose={(restoreFocus) => {
            const { tabId } = tabMenuAt;
            setTabMenuAt(null);
            if (restoreFocus) tabElement(tabId)?.focus();
          }}
        />
      )}
      {listOpen !== null && (
        <DeskMenu
          kind="tabs"
          label={listLabel}
          anchor={listOpen}
          opener={listRef.current}
          items={entries.map(({ tabId, title, glyph }) => ({
            id: tabId,
            label: title.text,
            glyph,
            checked: tabId === props.activeTabId,
            onSelect: () => {
              props.onFocusTab(tabId);
              focusNext.current = tabId;
            },
          }))}
          onClose={(restoreFocus) => {
            setListOpen(null);
            if (restoreFocus) listRef.current?.focus();
          }}
        />
      )}
    </div>
  );
}
