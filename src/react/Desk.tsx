import {
  createContext,
  lazy,
  memo,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ComponentType,
  type ErrorInfo,
  type KeyboardEvent as ReactKeyboardEvent,
  type LazyExoticComponent,
  type ReactNode,
} from 'react';
import { createPortal, flushSync } from 'react-dom';

import type { OpenListItemArgs } from '../core/beside.ts';
import { collapsedDropTarget, projectSession, sessionWindowId } from '../core/collapse.ts';
import { offeredDropZone, splitForZone } from '../core/dropZone.ts';
import { canJoinLinkGroup } from '../core/linkGroups.ts';
import type { LinkGroup, TabRecord } from '../core/session.ts';
import { tabTitle } from '../core/tabTitle.ts';
import {
  enclosingSplit,
  layoutWindowTree,
  listWindows,
  parentSplit,
  retainLaidOutWindows,
  type SplitAround,
  type SplitDirection,
  type SplitKind,
  type SplitSlot,
  type WindowLeaf,
  type WindowNode,
  type WindowSlot,
} from '../core/windowTree.ts';
import { formatLabel, type DotabAllLabels } from '../locales/labels.ts';
import { NarrowHeadingsContext, useDotab, useDotabEnvironment } from './context.tsx';
import { AddressNote, copyText, type AddressCopy } from './CopyAddress.tsx';
import { DeskMenu, type DeskMenuItem } from './DeskMenu.tsx';
import { DeskWindow } from './DeskWindow.tsx';
import { LinkGroupControl, LinkGroupDot } from './LinkGroupControl.tsx';
import { TabProvider, type TabHandle } from './tab.tsx';
import { TabBodyLayer } from './TabBodyLayer.tsx';
import { TabErrorBoundary } from './TabErrorBoundary.tsx';
import { TabLauncher } from './TabLauncher.tsx';
import {
  drawableLauncherEntries,
  tabElementIds,
  tabNameOf,
  type LauncherCategory,
  type LauncherEntry,
  type LauncherOptions,
  type TabTypeDefinition,
} from './types.ts';
import type { DotabActions } from './useDotabSession.ts';
import { COLLAPSE_MEDIA_QUERY, useViewportCollapsed } from './useViewportCollapsed.ts';
import { WindowPlane } from './WindowPlane.tsx';

/**
 * What the desk takes: what its launcher offers and how, and what a tab shows while its surface
 * arrives.
 */
export interface DeskProps {
  /** The launcher's headings, in order (`[{ id: 'analysis', title: 'Analysis' }]`). */
  readonly categories?: readonly LauncherCategory[];
  /**
   * Which types the launcher offers right now: a permission, a mode, a licence. Presentation only:
   * what a person may not open must be refused where the data is, not merely left off a menu.
   * Hide a gated type until the answer is known, so nobody sees a flash of entries they cannot use.
   */
  readonly offers?: (type: TabTypeDefinition) => boolean;
  /** Shown in a tab while its surface, loaded on demand, arrives. The word "Loading…" unless given. */
  readonly loading?: ReactNode;
  /**
   * The media query under which the desk collapses to one strip holding every tab; `null` never
   * collapses. The stylesheet's own breakpoint unless given.
   */
  readonly collapseQuery?: string | null;
  /**
   * The media query under which a desk that is not collapsed draws every division down, windows
   * side by side in the session standing one below the other; none unless given. With
   * `collapseQuery: null` and `STACK_MEDIA_QUERY` a desk divides on the narrowest screen too, and on
   * one wider than tall, or widened, its windows stand side by side again.
   */
  readonly stackQuery?: string | null;
  /**
   * Gives a window's heading a narrow form where it has little room: in every window under 600
   * pixels (`NARROW_HEADING`), and in every window on a screen under the stylesheet's own breakpoint.
   * The strip draws names alone while the tabs do not fit with their glyphs, the link control is one
   * button, and the window's actions stand in the menu of its one control; under a finger what is
   * pressed is 40 pixels high. Off unless given. A program with `stackQuery` wants it.
   */
  readonly narrowHeadings?: boolean;
  /**
   * A launcher of the program's own entries in place of the tab types, on every window's "+" and in
   * an empty window: listed under their groups, and handed back with the window whose launcher was
   * used when one is chosen. With it, `categories` and `offers` are not used.
   */
  readonly launcher?: LauncherOptions;
  /** Told when a tab's surface throws; the tab itself already shows a panel with a retry. */
  readonly onTabError?: (error: Error, info: ErrorInfo, tab: TabRecord) => void;
  /**
   * Draws the link-group control in each window's heading, for the tab in front of it, rather
   * than in the surface: said for a tab, what it is over and what a new group starts from, or
   * `null` for a tab that is not linked. The control does what `TabLinkGroupControl` does.
   */
  readonly linkControl?: (tab: TabRecord) => HeadingLinkControl | null | undefined;
  /**
   * The address that opens a tab, whole ("https://…/orders/12"), for a program whose tabs have one;
   * `null` for a tab without. Each such tab then carries a button that copies it, unless a
   * narrow heading has no room for that; the menu of a tab has it too, and of a window with a narrow heading.
   *
   * It is called while the desk renders, for whether a tab has an address, and again when the button is
   * pressed, for the address as it is then: it must be pure and cheap. One that throws gives none.
   */
  readonly tabAddress?: (tab: TabRecord) => string | null | undefined;
  /**
   * Parts of the headings that speak of one window at a time, drawn once instead, for the window with the
   * focus, in elements of the program's own (of its top bar, say): `link`, the link control of its tab
   * in front; `window`, what is done with the window (divide it, trade places, its size, close it). A part
   * without an element stands in every heading, as it does without this.
   */
  readonly outside?: { readonly link?: Element | null; readonly window?: Element | null };
  readonly className?: string;
}

/** What the link-group control of a window's heading knows of the tab in front. */
export interface HeadingLinkControl<G = unknown> {
  /** What the tab is over (a document's id), or `null` (the default) when it may link with anything. */
  readonly scope?: string | null;
  /** The shared state a group made from the tab starts with: where the tab stands now. */
  readonly shared: G | (() => G);
}

/**
 * The desk: the session's windows drawn on one plane, each with its tab strip and launcher, and
 * every open tab's surface laid over the window that holds it. It is the wiring and nothing
 * more: the session (`useDotab`), its projection (`projectSession`), the flat layout
 * (`layoutWindowTree`) and the two layers drawn from it, the window chrome (`WindowPlane`,
 * `DeskWindow`) and the tab bodies (`TabBodyLayer`).
 *
 * Under the collapse breakpoint the projection gathers every window into one strip: collapse,
 * never feature removal. Every tab stays reachable and nothing here filters one out. A program may
 * have its desk divide on a narrow screen instead (`collapseQuery: null`, with `stackQuery`).
 *
 * With `narrowHeadings` a window's heading goes by its own room, whether the screen is narrow or a
 * division made the window so.
 *
 * The desk fills its parent, which must have a definite height (`AppFrame` gives it one).
 *
 * F6 and Shift+F6, pressed with the keyboard anywhere in the desk, take it to the next window and
 * the one before, in the order the windows are laid out: to the tab in front of that window, or
 * to the launcher of an empty one (the words of an empty list, or, when it offers nothing, the
 * window's first control).
 */
export function Desk(props: DeskProps) {
  const handle = useDotab();
  const { labels, dragScope, settings } = useDotabEnvironment();
  // With settings the session hook names a new group from theirs.
  const groupNames = settings === null ? labels.linkGroupNames : undefined;
  // Ids of the desk's own, so that a tab and its body can name each other with two desks on a page.
  const idPrefix = `dotab${useId().replace(/[^A-Za-z0-9_-]/g, '')}-`;
  const collapsed = useViewportCollapsed(props.collapseQuery === undefined ? COLLAPSE_MEDIA_QUERY : props.collapseQuery);
  const stacked = useViewportCollapsed(props.stackQuery ?? null);
  const plan = projectSession(handle.session, { collapsed, stacked });
  // A person who divides a stacked desk is offered one split and names no side: it follows the screen.
  const splitKind: SplitKind = plan.stacked ? 'follow' : 'held';
  const layout = useMemo(() => layoutWindowTree(plan.tree), [plan.tree]);
  const deskRef = useRef<HTMLDivElement | null>(null);

  // Which headings are narrow: the one strip of a collapsed desk, and, where the program has them
  // (`narrowHeadings`), every one on a narrow screen, and on a wider one those of windows
  // under `NARROW_HEADING`. By the model (the plane's width times the window's fraction), so that a
  // window made by a division is drawn right at once; the plane is measured before the first paint,
  // and drawn from again only where its new width changes the answer.
  const narrowHeadings = props.narrowHeadings === true;
  const narrowScreen = useViewportCollapsed(COLLAPSE_MEDIA_QUERY);
  const planeWidth = useRef(Infinity);
  const [, drawAgain] = useReducer((count: number) => count + 1, 0);
  const narrowIn = (width: number) => (slot: WindowSlot) => plan.collapsed || (narrowHeadings && (narrowScreen || width * slot.rect.width < NARROW_HEADING));
  const narrowWindows = new Set(layout.windows.filter(narrowIn(planeWidth.current)).map((slot) => slot.id));
  const readPlane = useRef((_width: number): boolean => false);
  useLayoutEffect(() => {
    readPlane.current = (width) => {
      planeWidth.current = width;
      return layout.windows.some((slot) => narrowIn(width)(slot) !== narrowWindows.has(slot.id));
    };
  });
  // The divisions that follow the shape of their room are turned as it changes, before the paint: at
  // each new size of the plane, and with each new tree or as the desk is stacked or no longer.
  const { tree } = handle.session;
  const sized = useRef({ width: 0, height: 0 });
  const turnNow = useRef((_resized: boolean) => {});
  useLayoutEffect(() => {
    turnNow.current = (resized) => {
      const box = deskRef.current?.querySelector('.dotab-plane')?.getBoundingClientRect();
      if (box === undefined || collapsed) return;
      // A plane that lost height alone while somebody types under a finger made room for the
      // on-screen keyboard: nothing turns under what is being typed.
      const keyboard = box.height < sized.current.height && isTypingByTouch();
      // The size held then stands until the plane's next resize, not until the field is left: what is
      // pressed next is pressed while the keyboard is still up.
      const plane = box.width === sized.current.width && (keyboard || !resized) ? sized.current : { width: box.width, height: box.height };
      sized.current = plane;
      handle.turnSplits?.({ plane, stacked });
    };
  });
  useLayoutEffect(() => turnNow.current(false), [tree, stacked, collapsed]);
  useLayoutEffect(() => {
    const plane = deskRef.current?.querySelector('.dotab-plane') ?? null;
    if (plane === null) return;
    if (readPlane.current(plane.getBoundingClientRect().width)) drawAgain();
    if (typeof ResizeObserver === 'undefined') return;
    // Drawn in the frame that shows the new size, not in the one after it.
    const observer = new ResizeObserver(() => {
      flushSync(() => turnNow.current(true));
      if (readPlane.current(plane.getBoundingClientRect().width)) flushSync(drawAgain);
    });
    observer.observe(plane);
    return () => observer.disconnect();
  }, []);

  const { types } = handle;
  const typeOf = useMemo(() => {
    const byId = new Map(types.map((type) => [type.id, type]));
    return (typeId: string) => byId.get(typeId);
  }, [types]);
  const { offers } = props;
  const offered = useMemo(
    () => types.filter((type) => type.launchable !== false && (offers === undefined || offers(type))),
    [types, offers],
  );

  // Each window's rendered header height, so the tab-body layer starts exactly below it.
  const [headerHeights, setHeaderHeights] = useState<ReadonlyMap<string, number>>(new Map());
  const reportHeaderHeight = useCallback((windowId: string, height: number) => {
    setHeaderHeights((previous) => (previous.get(windowId) === height ? previous : new Map(previous).set(windowId, height)));
  }, []);
  // A closed window's height leaves the map when its id leaves the layout. The windows that stay
  // keep theirs; one that comes back (the collapsed strip widening again) measures on mount.
  const laidOutWindowIds = layout.windows.map((slot) => slot.id).join(' ');
  useEffect(() => {
    setHeaderHeights((previous) => retainLaidOutWindows(previous, layout));
    // The ids alone say when a window came or went; the layout's rectangles change far more often.
  }, [laidOutWindowIds]);

  // What the desk is handed for its tabs reaches them without being a prop of theirs: a program
  // that writes `loading` or `onTabError` inline hands a new one on every render, and that alone
  // must render no surface again.
  const onTabError = useRef(props.onTabError);
  useEffect(() => {
    onTabError.current = props.onTabError;
  });
  const reportTabError = useCallback((error: Error, info: ErrorInfo, tab: TabRecord) => onTabError.current?.(error, info, tab), []);

  // The session's own window of every tab: what a surface is told, collapsed or not.
  const sessionTree = handle.session.tree;
  const windowOfTab = useMemo(() => {
    const byTab = new Map<string, string>();
    for (const window of listWindows(sessionTree)) {
      for (const tabId of window.tabIds) if (!byTab.has(tabId)) byTab.set(tabId, window.id);
    }
    return byTab;
  }, [sessionTree]);

  // A window id of the plan as the session knows it. Collapsed, the plan's one window is the
  // projection's own, which the session has never held: every action that names a window goes
  // through here, so none of them is refused there.
  const own = (windowId: string) => sessionWindowId(handle.session, windowId);

  // The program's entries for the launchers of empty windows: read at most once a render, whatever
  // the number of empty windows, and the same array handed to each.
  const { launcher } = props;
  // The program's callbacks are its own code: one that throws costs the launcher its entries (an
  // empty list, with its words) or the choice, not the desk, and is told once on the console.
  const reported = useRef(new Set<string>());
  const report = (what: string, error: unknown) => {
    if (reported.current.has(what)) return;
    reported.current.add(what);
    console.error(`dotab: the launcher's ${what}`, error);
  };
  // A row that cannot be drawn (a `null`, one without a label) costs that row alone, told once.
  const readEntries = (): readonly LauncherEntry[] => {
    if (launcher === undefined) return NO_ENTRIES;
    let listed: unknown;
    try {
      listed = launcher.entries();
    } catch (error) {
      report('entries() threw', error);
      return NO_ENTRIES;
    }
    const { entries, dropped } = drawableLauncherEntries(listed);
    if (!Array.isArray(listed)) report('entries() gave no array', listed);
    else if (dropped > 0) report('entries() gave rows that cannot be drawn', `${dropped} of ${listed.length} dropped`);
    return entries.length === 0 ? NO_ENTRIES : entries;
  };
  const anyEmpty = launcher !== undefined && layout.windows.some((slot) => slot.window.activeTabId === null);
  const inlineEntries = anyEmpty ? readEntries() : NO_ENTRIES;
  const readInlineEntries = () => inlineEntries;

  function launcherFor(windowId: string, inline: boolean) {
    // Without the program's own launcher the props are exactly those of a launcher of types.
    const ownLauncher = launcher === undefined ? {} : {
      entries: inline ? readInlineEntries : readEntries,
      empty: launcher.empty,
      onChooseEntry: (entry: LauncherEntry) => {
        try {
          launcher.onChoose(entry, { windowId: own(windowId) });
        } catch (error) {
          report('onChoose() threw', error);
        }
      },
    };
    return (
      <TabLauncher
        inline={inline}
        types={offered}
        categories={props.categories}
        labels={labels}
        onOpen={(typeId) => handle.openTab({ typeId, windowId: own(windowId) })}
        {...ownLauncher}
      />
    );
  }

  // Each window is named by its place in the layout, as the keyboard and the menus count them.
  const windowNames = new Map(layout.windows.map((slot, index) => [slot.id, formatLabel(labels.windowName, { number: index + 1 })]));

  /** A window as a menu names it: its name, and the title of the tab it shows. */
  function describeWindow(window: WindowLeaf): string {
    const name = windowNames.get(window.id) ?? window.id;
    const tab = window.activeTabId === null ? undefined : handle.session.tabs.find((record) => record.id === window.activeTabId);
    if (tab === undefined) return name;
    const type = typeOf(tab.typeId);
    return `${name}: ${tabTitle(tab, type ? type.title : tab.typeId, tabNameOf(type, tab)).text}`;
  }

  // After a menu's action, or Delete on a window's last tab, the keyboard goes to the focused tab
  // (the one moved, split off or left), or to the tab named (one moved along its strip, which stays
  // where it was in the focus order); with no tab to go to, to an empty window's launcher, as F6,
  // else to a window's first control, else (or when what was found refuses the focus, hidden by a
  // program's sheet, say) to the desk itself, focusable for that moment.
  const [focusAsked, setFocusAsked] = useState<{ readonly count: number; readonly tabId: string | null }>({ count: 0, tabId: null });
  const focusedTabId = handle.session.focusedTabId;
  useEffect(() => {
    if (focusAsked.count === 0) return;
    const wanted = focusAsked.tabId ?? focusedTabId;
    const tab = wanted === null ? null : document.getElementById(tabElementIds(idPrefix, wanted).tab);
    const desk = deskRef.current;
    const target = tab
      ?? desk?.querySelector<HTMLElement>('.dotab-window__empty button')
      ?? desk?.querySelector<HTMLElement>('.dotab-window__controls button')
      ?? null;
    const focusDesk = () => {
      if (desk === null) return;
      desk.tabIndex = -1;
      desk.addEventListener('blur', () => desk.removeAttribute('tabindex'), { once: true });
      desk.focus();
    };
    if (target === null) focusDesk();
    else {
      target.focus();
      if (document.activeElement !== target) focusDesk();
    }
    // Asked for alone: a focus that moves for any other reason leaves the keyboard be.
  }, [focusAsked]);
  // What an item opened beside its list goes by, read when it is pressed: the plane's size, whether
  // one strip stands for the windows and whether they stand one below the other. One function for
  // the desk's life: it renders no surface.
  const planNow = useRef(plan);
  useEffect(() => {
    planNow.current = plan;
  });
  const measure = useCallback((): DeskRoom => {
    const box = deskRef.current?.querySelector('.dotab-plane')?.getBoundingClientRect();
    return { plane: { width: box?.width ?? 0, height: box?.height ?? 0 }, collapsed: planNow.current.collapsed, stacked: planNow.current.stacked };
  }, []);
  const askFocus = useCallback((tabId: string | null = null) => {
    setFocusAsked((asked) => ({ count: asked.count + 1, tabId }));
  }, []);

  // The address of a tab, as the program gives it now.
  const { tabAddress } = props;
  function addressOf(tabId: string): string | null {
    const tab = handle.session.tabs.find((record) => record.id === tabId);
    if (tabAddress === undefined || tab === undefined) return null;
    try {
      return tabAddress(tab) || null;
    } catch {
      return null;
    }
  }
  const hasAddress = tabAddress === undefined ? undefined : (tabId: string) => addressOf(tabId) !== null;
  const [copy, setCopy] = useState<AddressCopy | null>(null);
  const [noteAt, setNoteAt] = useState<DOMRect | null>(null);
  const copies = useRef(0);
  const closeNote = useCallback(() => {
    setCopy(null);
    setNoteAt(null);
  }, []);
  /** Copies a tab's address; `opener` is the control it was asked of. */
  async function copyAddress(tabId: string, opener: Element | null) {
    const address = addressOf(tabId);
    if (address === null) return;
    copies.current += 1;
    const mine = copies.current;
    closeNote();
    const copied = await copyText(address);
    if (mine !== copies.current) return;
    setCopy({ tabId, address, copied });
    // The button itself says that it copied; where there is none in view a note does.
    const button = document.getElementById(tabElementIds(idPrefix, tabId).tab)?.querySelector('.dotab-tab-strip__copy') ?? null;
    const at = button?.getClientRects()[0];
    const strip = button?.closest('.dotab-tab-strip')?.getBoundingClientRect();
    const shown = at !== undefined && strip !== undefined && at.left >= strip.left - 1 && at.right <= strip.right + 1;
    if (!copied || !shown) setNoteAt((shown ? button : opener ?? deskRef.current)?.getBoundingClientRect() ?? null);
  }
  useEffect(() => {
    if (copy === null || !copy.copied) return;
    const timer = setTimeout(closeNote, COPIED_FOR);
    return () => clearTimeout(timer);
  }, [copy, closeNote]);
  const copyEntry = (tabId: string | null, opener: () => Element | null): readonly DeskMenuItem[] =>
    tabId === null || addressOf(tabId) === null
      ? []
      : [{ id: 'copy-address', label: labels.copyAddress, separated: true, onSelect: () => void copyAddress(tabId, opener()) }];

  const thenFocus = (act: () => void, tabId: string | null = null) => () => {
    act();
    askFocus(tabId);
  };

  /**
   * A tab put at `index` of a window's strip: a drop on the strip, and Move left and Move right of
   * its menu. The collapsed strip's positions run over every window's tabs, so there the place is
   * found among the session's own.
   */
  function placeTab(window: WindowLeaf, tabId: string, index: number) {
    handle.moveTab(plan.collapsed ? { tabId, ...collapsedDropTarget(handle.session, index) } : { tabId, toWindowId: window.id, index });
  }

  /**
   * A tab's menu: to another window, each named; one place left or right along its strip, as a
   * drag along it does; into a new window to the right or below; closed, or the only tab of its
   * window. A stacked desk offers one split, which is below there and at the right on a wide desk. The collapsed strip,
   * which stands for every window and shows none, offers moving along the strip and closing alone.
   */
  function tabMenuFor(window: WindowLeaf) {
    return (tabId: string): readonly DeskMenuItem[] => {
      const alone = window.tabIds.length <= 1;
      const at = window.tabIds.indexOf(tabId);
      const items: DeskMenuItem[] = [];
      const along: readonly DeskMenuItem[] = [
        { id: 'move-left', label: labels.moveTabLeft, disabled: at <= 0, onSelect: thenFocus(() => placeTab(window, tabId, at - 1), tabId) },
        { id: 'move-right', label: labels.moveTabRight, disabled: at < 0 || at >= window.tabIds.length - 1, onSelect: thenFocus(() => placeTab(window, tabId, at + 1), tabId) },
      ];
      if (!plan.collapsed) {
        for (const slot of layout.windows) {
          if (slot.id === window.id) continue;
          items.push({
            id: `move:${slot.id}`,
            label: formatLabel(labels.moveTabTo, { window: describeWindow(slot.window) }),
            onSelect: thenFocus(() => {
              handle.moveTab({ tabId, toWindowId: slot.id });
              handle.focusTab(tabId);
            }),
          });
        }
        items.push({ ...along[0]!, separated: items.length > 0 }, along[1]!);
        if (plan.stacked) {
          items.push({
            id: 'split', label: labels.splitTab, disabled: alone,
            onSelect: thenFocus(() => handle.moveTabIntoSplit({ tabId, windowId: window.id, direction: 'row', placement: 'after', kind: 'follow' })),
          });
        } else {
          items.push({
            id: 'split-right', label: labels.splitTabRight, disabled: alone,
            onSelect: thenFocus(() => handle.moveTabIntoSplit({ tabId, windowId: window.id, direction: 'row', placement: 'after' })),
          });
          items.push({
            id: 'split-down', label: labels.splitTabDown, disabled: alone,
            onSelect: thenFocus(() => handle.moveTabIntoSplit({ tabId, windowId: window.id, direction: 'column', placement: 'after' })),
          });
        }
      } else {
        items.push(...along);
      }
      items.push(...copyEntry(tabId, () => document.getElementById(tabElementIds(idPrefix, tabId).tab)));
      items.push({ id: 'close', label: labels.closeTab, separated: items.length > 0, onSelect: thenFocus(() => handle.closeTab(tabId)) });
      if (!plan.collapsed) {
        // An action a program's own handle may lack: then not offered as one to choose.
        const { closeOtherTabs } = handle;
        items.push({
          id: 'close-others', label: labels.closeOtherTabs, disabled: alone || closeOtherTabs === undefined,
          onSelect: thenFocus(() => closeOtherTabs?.(tabId)),
        });
      }
      return items;
    };
  }

  /**
   * A window's menu, from its move control: trade places with each other window, make the two
   * sides of its split equal, widen and narrow it, make it taller and shorter, each by a step of
   * its split. What does not apply is listed disabled. A window whose menu would offer nothing to
   * choose (the lone window of a desk) has none, and its move control is a drag handle alone, as
   * the collapsed strip's is. The menu of a narrow heading stands in for its other controls too:
   * divide the window (one entry on a stacked desk, `splitWindow`), and close it; longer for that, it leaves
   * out what does not apply.
   */
  function windowMenuFor(window: WindowLeaf): (() => readonly DeskMenuItem[]) | undefined {
    if (plan.collapsed) return undefined;
    const narrow = narrowWindows.has(window.id);
    const entries = (() => {
      // The tree as it is drawn: on a stacked desk a window is made taller where it was made wider.
      const { tree } = plan;
      const items: DeskMenuItem[] = [];
      for (const slot of layout.windows) {
        if (slot.id === window.id) continue;
        items.push({
          id: `swap:${slot.id}`,
          label: formatLabel(labels.swapWindowWith, { window: describeWindow(slot.window) }),
          onSelect: () => handle.swapWindows(window.id, slot.id),
        });
      }
      const parent = parentSplit(tree, window.id);
      items.push({
        id: 'even', label: labels.evenSplit, separated: items.length > 0, disabled: parent === null || parent.split.ratio === 0.5,
        onSelect: () => {
          if (parent !== null) handle.resizeWindow(parent.split.id, 0.5);
        },
      });
      // A step of the split that grows the window (by > 0) or shrinks it: the ratio of the split's
      // first side moves towards the window's side, within the limits the tree keeps.
      const step = (around: SplitAround | null, by: number, id: string, label: string, separated = false): DeskMenuItem => {
        const ratio = around === null ? null : around.split.ratio + (around.side === 'first' ? by : -by);
        const fits = ratio !== null && ratio >= MIN_SPLIT - 1e-9 && ratio <= MAX_SPLIT + 1e-9;
        return {
          id, label, separated, disabled: !fits,
          onSelect: () => {
            if (around !== null && ratio !== null) handle.resizeWindow(around.split.id, ratio);
          },
        };
      };
      const across = enclosingSplit(tree, window.id, 'row');
      const down = enclosingSplit(tree, window.id, 'column');
      items.push(step(across, WINDOW_STEP, 'widen', labels.widenWindow, true));
      items.push(step(across, -WINDOW_STEP, 'narrow', labels.narrowWindow));
      items.push(step(down, WINDOW_STEP, 'taller', labels.heightenWindow));
      items.push(step(down, -WINDOW_STEP, 'shorter', labels.shortenWindow));
      return items;
    })();
    const enabled = entries.filter((entry) => entry.disabled !== true);
    if (!narrow) return enabled.length > 0 ? () => entries : undefined;
    const split = (direction: SplitDirection, id: string, label: string): DeskMenuItem => ({ id, label, onSelect: () => handle.splitWindow(window.id, direction, splitKind) });
    const all: readonly DeskMenuItem[] = [
      ...(plan.stacked
        ? [split('row', 'split', labels.splitWindow)]
        : [split('row', 'split-right', labels.splitRight), split('column', 'split-down', labels.splitDown)]),
      ...enabled.map((entry, index) => (index === 0 ? { ...entry, separated: true } : entry)),
      ...copyEntry(window.activeTabId, () => deskRef.current?.querySelector(`.dotab-window[data-window-id="${CSS.escape(window.id)}"] .dotab-window__drag-handle`) ?? null),
      { id: 'close', label: labels.closeWindow, separated: true, onSelect: thenFocus(() => handle.closeWindow(window.id)) },
    ];
    return () => all;
  }

  /** A divider's name: the size of the first window of the split's first side. */
  function dividerName(split: SplitSlot): string {
    const node = splitNode(plan.tree, split.id);
    const first = node === null || node.type === 'leaf' ? null : listWindows(node.first)[0] ?? null;
    return formatLabel(labels.resizeWindow, { window: first === null ? split.id : describeWindow(first) });
  }

  /** F6 and Shift+F6: the keyboard to the next window, or the one before. */
  function onDeskKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'F6' || event.altKey || event.ctrlKey || event.metaKey) return;
    // Taken already, or come through a portal from what is drawn outside the desk (a dialog of a
    // program's, one of the desk's own menus): not the desk's to act on.
    if (event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return;
    const order = layout.windows.map((slot) => slot.id);
    const here = whereFocusIs(event.target as Element);
    const at = here === null ? -1 : order.indexOf(here);
    const next = order[(at + (event.shiftKey ? -1 : 1) + order.length) % order.length];
    const window = next === undefined ? null : event.currentTarget.querySelector(`.dotab-window[data-window-id="${CSS.escape(next)}"]`);
    // The tab in front, else an empty window's launcher (its first entry, or the words of an empty
    // list), else the window's first control: there is always somewhere to go.
    const target = window?.querySelector<HTMLElement>('[role="tab"][tabindex="0"], .dotab-window__empty button, .dotab-window__empty .dotab-launcher__empty')
      ?? window?.querySelector<HTMLElement>('.dotab-window__controls button');
    if (target === null || target === undefined) return;
    event.preventDefault();
    target.focus();
  }

  /** The window the keyboard is in: the one holding the element, or holding the tab whose body holds it. */
  function whereFocusIs(element: Element): string | null {
    const window = element.closest<HTMLElement>('.dotab-window');
    if (window !== null) return window.dataset.windowId ?? null;
    const tabId = element.closest<HTMLElement>('.dotab-tab-body')?.dataset.tabId;
    if (tabId === undefined) return null;
    return layout.windows.find((slot) => slot.window.tabIds.includes(tabId))?.id ?? null;
  }

  /** The link-group control of a window's heading, for its tab in front, when the program asks for one. */
  function linkControlFor(window: WindowLeaf, inHeading = true, dot = false): ReactNode {
    const { linkControl } = props;
    if (linkControl === undefined || window.activeTabId === null) return null;
    const tab = handle.session.tabs.find((record) => record.id === window.activeTabId);
    if (tab === undefined) return null;
    let asked: HeadingLinkControl | null | undefined;
    try {
      asked = linkControl(tab);
    } catch {
      // The program's own code, reading a stored state: one that throws costs the heading its control, not the desk.
      asked = null;
    }
    if (asked === null || asked === undefined) return null;
    const scope = asked.scope ?? null;
    const { shared } = asked;
    const current = handle.session.linkGroups.find((group) => group.members.includes(tab.id)) ?? null;
    const Control = dot ? LinkGroupDot : LinkGroupControl;
    return (
      <Control
        inHeading
        tabName={tabTitle(tab, typeOf(tab.typeId)?.title ?? tab.typeId, tabNameOf(typeOf(tab.typeId), tab)).text}
        compact={inHeading && narrowWindows.has(window.id)}
        linkGroups={handle.session.linkGroups.filter((group) => group.id === current?.id || canJoinLinkGroup(group, scope))}
        currentGroupId={current?.id ?? null}
        onSetGroup={(groupId) => handle.setTabLinkGroup(tab.id, groupId)}
        onCreateGroup={() => handle.createLinkGroupWithTab({
          tabId: tab.id, scope, names: groupNames, shared: typeof shared === 'function' ? (shared as () => unknown)() : shared,
        })}
        onRenameGroup={handle.renameLinkGroup}
      />
    );
  }

  // The window the parts outside the headings speak of: the one with the focus, else the first.
  const ownWindow = layout.windows.find((slot) => focusedTabId !== null && slot.window.tabIds.includes(focusedTabId))?.window ?? layout.windows[0]?.window;
  const frontTab = handle.session.tabs.find((record) => record.id === ownWindow?.activeTabId);
  const frontName = frontTab === undefined ? '' : tabTitle(frontTab, typeOf(frontTab.typeId)?.title ?? frontTab.typeId, tabNameOf(typeOf(frontTab.typeId), frontTab)).text;

  const inertLink = (dot: boolean) => {
    const Control = dot ? LinkGroupDot : LinkGroupControl;
    return <Control inHeading disabled tabName={frontName} linkGroups={[]} currentGroupId={null} onSetGroup={() => {}} onCreateGroup={() => {}} onRenameGroup={() => {}} />;
  };

  function renderWindow(window: WindowLeaf) {
    return (
      <DeskWindow
        key={window.id}
        window={window}
        name={windowNames.get(window.id)}
        idPrefix={idPrefix}
        tabMenu={tabMenuFor(window)}
        windowMenu={props.outside?.window ? undefined : windowMenuFor(window)}
        actionsOutside={Boolean(props.outside?.window)}
        onKeyboardLeft={askFocus}
        linkControl={props.outside?.link ? null : linkControlFor(window)}
        linkPlace={!props.outside?.link && narrowWindows.has(window.id) && props.linkControl !== undefined}
        tabs={handle.session.tabs}
        linkGroups={handle.session.linkGroups}
        typeOf={typeOf}
        focusedTabId={handle.session.focusedTabId}
        onFocusTab={handle.focusTab}
        onCloseTab={handle.closeTab}
        onDropTab={(tabId, _fromWindowId, index) => placeTab(window, tabId, index)}
        onDropTabZone={(tabId, _fromWindowId, zone) => {
          // The collapsed strip offers the centre alone (`offeredDropZone`); asked again here, so no edge splits it whatever was lit.
          const split = splitForZone(offeredDropZone(zone, plan.collapsed, plan.stacked), plan.stacked);
          if (split === null) handle.moveTab({ tabId, toWindowId: own(window.id) });
          else handle.moveTabIntoSplit({ tabId, windowId: own(window.id), ...split, kind: splitKind });
        }}
        onSplit={(direction) => handle.splitWindow(own(window.id), direction, splitKind)}
        onCloseWindow={() => {
          // The button goes with its window: the keyboard, if it was there, goes on as after a menu's action.
          const held = document.activeElement?.closest<HTMLElement>('.dotab-window')?.dataset.windowId === window.id;
          handle.closeWindow(own(window.id));
          if (held) askFocus();
        }}
        onSwapWindows={(sourceWindowId) => handle.swapWindows(own(sourceWindowId), own(window.id))}
        collapsed={plan.collapsed}
        narrow={narrowWindows.has(window.id)}
        stacked={plan.stacked}
        hasAddress={hasAddress}
        onCopyAddress={(tabId) => void copyAddress(tabId, null)}
        copiedTabId={copy?.copied ? copy.tabId : null}
        launcher={launcherFor(window.id, false)}
        inlineLauncher={launcherFor(window.id, true)}
        onHeaderHeight={reportHeaderHeight}
        labels={labels}
        dragScope={dragScope}
      />
    );
  }

  return (
   <NarrowHeadingsContext.Provider value={narrowHeadings}>
    <div ref={deskRef} className={`dotab-desk${plan.stacked ? ' dotab-desk--stacked' : ''}${narrowHeadings ? ' dotab-desk--narrow-headings' : ''}${props.className ? ` ${props.className}` : ''}`} onKeyDown={onDeskKeyDown}>
      {/* The tab bodies come after ALL the window chrome in document order, so the keyboard (Tab)
          and a screen reader reach every window's strip and controls before any body, whatever
          the windows' visual arrangement. Interleaving them would move a body among its siblings
          whenever its tab changed windows, and a moved element loses its scroll position. */}
      <WindowPlane layout={layout} renderWindow={renderWindow} onResize={handle.resizeWindow} dragScope={dragScope} dividerName={dividerName}>
       <LoadingContext.Provider value={props.loading}>
        <TabBodyLayer
          layout={layout}
          tabs={handle.session.tabs}
          headerHeights={headerHeights}
          focusedTabId={handle.session.focusedTabId}
          idPrefix={idPrefix}
          renderTabBody={(tab, windowId) => (
            <TabBody
              key={tab.id}
              tab={tab}
              // Collapsed, the window on screen is the projection's; the tab's own is the session's.
              windowId={windowOfTab.get(tab.id) ?? own(windowId)}
              type={typeOf(tab.typeId) ?? null}
              linkGroups={handle.session.linkGroups}
              actions={handle.actions}
              measure={measure}
              labels={labels}
              groupNames={groupNames}
              onTabError={reportTabError}
            />
          )}
        />
       </LoadingContext.Provider>
      </WindowPlane>
      {props.outside?.link && props.linkControl !== undefined && createPortal(
        <div className="dotab-common">
          {(ownWindow === undefined ? null : linkControlFor(ownWindow, false)) ?? inertLink(false)}
          {(ownWindow === undefined ? null : linkControlFor(ownWindow, false, true)) ?? inertLink(true)}
        </div>,
        props.outside.link,
      )}
      {props.outside?.window && ownWindow !== undefined && createPortal(
        <CommonWindowActions
          name={windowNames.get(ownWindow.id) ?? ''}
          menu={windowMenuFor(ownWindow)}
          stacked={plan.stacked}
          onSplit={(direction) => handle.splitWindow(own(ownWindow.id), direction, splitKind)}
          onClose={thenFocus(() => handle.closeWindow(own(ownWindow.id)))}
          labels={labels}
        />,
        props.outside.window,
      )}
      {tabAddress !== undefined && (
        <span className="dotab-desk__said" role="status">{copy === null ? '' : copy.copied ? labels.addressCopied : labels.addressNotCopied}</span>
      )}
      {copy !== null && noteAt !== null && (
        <AddressNote
          message={copy.copied ? labels.addressCopied : labels.addressNotCopied}
          fieldName={labels.address}
          address={copy.copied ? null : copy.address}
          anchor={noteAt}
          onClose={(restoreFocus) => {
            const { tabId } = copy;
            closeNote();
            if (restoreFocus) document.getElementById(tabElementIds(idPrefix, tabId).tab)?.focus();
          }}
        />
      )}
    </div>
   </NarrowHeadingsContext.Provider>
  );
}

/**
 * The width under which a window's heading is narrow, in pixels, on a screen of any width. (On a
 * screen under the stylesheet's own breakpoint every heading is.)
 */
export const NARROW_HEADING = 600;

/** Whether the keyboard is in something that takes text, on a device pressed with a finger. */
function isTypingByTouch(): boolean {
  if (typeof window.matchMedia !== 'function' || !window.matchMedia('(pointer: coarse)').matches) return false;
  const held = document.activeElement;
  return held instanceof HTMLElement && (held.isContentEditable || held.matches('input, textarea'));
}

/** How long, in milliseconds, a tab's button or the note says that its address was copied. */
const COPIED_FOR = 2000;

/** What is done with the window that has the focus, outside the headings (`DeskProps.outside`). */
function CommonWindowActions(props: {
  readonly name: string;
  readonly menu: (() => readonly DeskMenuItem[]) | undefined;
  readonly stacked: boolean;
  readonly onSplit: (direction: SplitDirection) => void;
  readonly onClose: () => void;
  readonly labels: DotabAllLabels;
}) {
  const { labels } = props;
  const [menuAt, setMenuAt] = useState<DOMRect | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const action = (label: string, mark: string, onClick: () => void) => (
    <button type="button" className="dotab-window__control" title={label} aria-label={`${props.name}: ${label}`} onClick={onClick}>{mark}</button>
  );
  return (
    <div className="dotab-common dotab-common--window" role="group" aria-label={props.name}>
      <button
        ref={opener}
        type="button"
        className="dotab-common__window"
        aria-haspopup="menu"
        aria-expanded={menuAt !== null}
        disabled={props.menu === undefined}
        title={formatLabel(labels.windowMenu, { window: props.name })}
        onClick={(event) => setMenuAt(menuAt === null ? event.currentTarget.getBoundingClientRect() : null)}
      >
        {props.name} <span aria-hidden="true">▾</span>
      </button>
      {props.stacked ? action(labels.splitWindow, '⬓', () => props.onSplit('row')) : (
        <>
          {action(labels.splitRight, '◫', () => props.onSplit('row'))}
          {action(labels.splitDown, '⬓', () => props.onSplit('column'))}
        </>
      )}
      {action(labels.closeWindow, '×', props.onClose)}
      {menuAt !== null && props.menu !== undefined && (
        <DeskMenu
          kind="window"
          label={formatLabel(labels.windowMenu, { window: props.name })}
          anchor={menuAt}
          opener={opener.current}
          items={props.menu()}
          onClose={(restoreFocus) => {
            setMenuAt(null);
            if (restoreFocus) opener.current?.focus();
          }}
        />
      )}
    </div>
  );
}

/** No entry: what the launchers of empty windows are handed when there is none of them to draw. */
const NO_ENTRIES: readonly LauncherEntry[] = [];

/** The split of that id in the tree, or `null`. */
function splitNode(node: WindowNode, splitId: string): WindowNode | null {
  if (node.type === 'leaf') return null;
  if (node.id === splitId) return node;
  return splitNode(node.first, splitId) ?? splitNode(node.second, splitId);
}

/** The share of a split a window's menu widens or narrows it by. */
const WINDOW_STEP = 0.05;
/** The limits the tree keeps a split's ratio within (`resizeSplit`). */
const MIN_SPLIT = 0.1;
const MAX_SPLIT = 0.9;

/* ── One tab's body ──────────────────────────────────────────────────────────────────────────── */

/**
 * The surfaces loaded on demand, one lazy component per `load` function for the life of the page:
 * calling `lazy()` during render would hand React a new component each time and remount the tab.
 * Kept by the function and not by the definition that names it, so a registry built anew (for
 * another language, say) with the same functions mounts no surface afresh.
 */
type Loader = NonNullable<TabTypeDefinition['load']>;
const LAZY_SURFACES = new WeakMap<Loader, LazyExoticComponent<ComponentType>>();

function surfaceOf(type: TabTypeDefinition): ComponentType | null {
  if (type.component) return type.component;
  const { load } = type;
  if (!load) return null;
  let surface = LAZY_SURFACES.get(load);
  if (!surface) {
    // A load that failed is forgotten: React keeps a rejected lazy component rejected for good,
    // so Retry, or the next tab of the type, must be given a new one to load again.
    surface = lazy(() =>
      load().catch((error: unknown) => {
        LAZY_SURFACES.delete(load);
        throw error;
      }),
    );
    LAZY_SURFACES.set(load, surface);
  }
  return surface;
}

/** What a tab shows while its surface arrives, as the desk was handed it; `undefined` for the word alone. */
const LoadingContext = createContext<ReactNode>(undefined);

function Loading({ label }: { readonly label: string }) {
  const given = useContext(LoadingContext);
  return <>{given ?? <div className="dotab-tab-loading">{label}</div>}</>;
}

/** The desk's plane in pixels, and whether it shows one strip in place of its windows. */
type DeskRoom = Required<Pick<OpenListItemArgs, 'plane' | 'collapsed' | 'stacked'>>;

interface TabBodyProps {
  readonly tab: TabRecord;
  readonly windowId: string;
  readonly type: TabTypeDefinition | null;
  readonly linkGroups: readonly LinkGroup[];
  readonly actions: DotabActions;
  readonly measure: () => DeskRoom;
  readonly labels: DotabAllLabels;
  /** The names a new link group takes, when no settings give them. */
  readonly groupNames: readonly string[] | undefined;
  readonly onTabError: (error: Error, info: ErrorInfo, tab: TabRecord) => void;
}

/**
 * One tab's surface, inside its own error boundary and its own tab context, which is the ONLY
 * way a surface reads its tab record or dispatches a change of its state or its link group.
 *
 * Memoised on what the surface can see. A divider dragged, a tab opened elsewhere or a window
 * swapped changes none of it, so no surface renders again for them; a change of the tab's own
 * record, of the link groups or of the window holding it does.
 */
const TabBody = memo(function TabBody(props: TabBodyProps) {
  const { tab, windowId, type, linkGroups, actions, measure, labels, groupNames } = props;
  const tabId = tab.id;
  // Raised by Retry, so that this body renders again and takes up a surface loaded anew.
  const [, setAttempt] = useState(0);

  const {
    setTabState, renameTab, closeTab, focusTab, setTabLinkGroup, createLinkGroupWithTab,
    renameLinkGroup, driveLinkGroup, rescopeLinkGroup, openTab, splitWindowWithTab, openListItem,
  } = actions;

  const context = useMemo<TabHandle>(() => ({
    tab,
    type,
    windowId,
    setState: (state) => setTabState(tabId, state),
    setTitle: (title) => renameTab(tabId, title),
    close: () => closeTab(tabId),
    focus: () => focusTab(tabId),
    linkGroups,
    linkGroup: linkGroups.find((group) => group.members.includes(tabId)) ?? null,
    joinLinkGroup: (groupId) => setTabLinkGroup(tabId, groupId),
    createLinkGroup: (args) => createLinkGroupWithTab({ names: groupNames, ...args, tabId }),
    renameLinkGroup,
    driveLinkGroup: (shared) => driveLinkGroup(tabId, shared),
    rescopeLinkGroup: (args) => rescopeLinkGroup({ ...args, tabId }),
    openTab: (args) => openTab({ windowId, ...args }),
    openBeside: (args) => splitWindowWithTab({ direction: 'row', ...args, windowId }),
    openListItem: (args) => {
      // Actions a program built itself may lack this one: the item is then a tab, as without room.
      if (openListItem) openListItem({ names: groupNames, ...args, tabId, ...measure() });
      else openTab({ typeId: args.typeId, windowId, state: args.state, title: args.title });
    },
  }), [
    tab, tabId, type, windowId, linkGroups, groupNames, setTabState, renameTab, closeTab, focusTab, setTabLinkGroup,
    createLinkGroupWithTab, renameLinkGroup, driveLinkGroup, rescopeLinkGroup, openTab, splitWindowWithTab,
    openListItem, measure,
  ]);

  const Surface = type ? surfaceOf(type) : null;
  if (!Surface) {
    // A persisted tab whose type this build does not register (or registers without a surface):
    // keep the tab visible and named rather than render a blank body.
    return <div className="dotab-tab-unknown">{tab.typeId}</div>;
  }

  const { onTabError } = props;
  return (
    <TabProvider value={context}>
      <TabErrorBoundary
        title={labels.tabFailed}
        retryLabel={labels.retry}
        onError={(error, info) => onTabError(error, info, tab)}
        onRetry={() => setAttempt((attempt) => attempt + 1)}
      >
        <Suspense fallback={<Loading label={labels.loading} />}>
          <Surface />
        </Suspense>
      </TabErrorBoundary>
    </TabProvider>
  );
});
