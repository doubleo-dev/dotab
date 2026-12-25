/**
 * The projections of a narrow desk: collapse, never feature removal. Below the breakpoint the desk
 * renders every open tab in ONE window strip; above it, the session's own split tree renders
 * as it is. A program may ask for a third, on a screen narrow and taller than wide: every window
 * drawn, but one below the other where the session has them side by side (`stackTree`). All are pure
 * projections of the same immutable session: none mutates the tree, so widening restores every
 * split and ratio simply by projecting again. The breakpoints themselves live with the renderer
 * (a `matchMedia` hook); this module only ever sees the booleans.
 *
 * Plain TypeScript with no dependency (no React, no DOM) for the same reason `windowTree.ts` and
 * `session.ts` are: the projection is tested directly under `node --test`.
 */

import type { Session } from './session.ts';
import { listWindows, windowHoldingTab, type WindowLeaf, type WindowNode } from './windowTree.ts';

/**
 * The synthetic window the collapsed projection renders. Its id is a constant, never minted from
 * the window id counter: the projection is derived on every render and must be stable, and the
 * constant can never collide with the counter's `window-N` ids.
 */
export const COLLAPSED_WINDOW_ID = 'window-collapsed';

/**
 * What the desk draws: the session's own tree, the same with every division down, or the one strip
 * that stands for it under the breakpoint.
 */
export interface RenderPlan {
  readonly collapsed: boolean;
  /** Every division is drawn down: windows side by side in the session stand one below the other. */
  readonly stacked: boolean;
  /** The session's own tree (same reference), stacked (`stackTree`), or one synthetic window when collapsed. */
  readonly tree: WindowNode;
  readonly focusedTabId: string | null;
}

/**
 * The active tab of the collapsed strip: the focused tab when one is set, else the first active
 * tab of the windows in depth-first order (so the visible surface stays visible), else the first
 * tab at all, else `null` for an empty desk.
 */
function collapsedActiveTab(
  session: Session,
  windows: readonly WindowLeaf[],
  tabIds: readonly string[],
): string | null {
  if (session.focusedTabId !== null && tabIds.includes(session.focusedTabId)) return session.focusedTabId;
  return windows.find((window) => window.activeTabId !== null)?.activeTabId ?? tabIds[0] ?? null;
}

/** The stacked form of each tree asked for: a tree is immutable, and the desk asks again at every render. */
const stackedTrees = new WeakMap<WindowNode, WindowNode>();

/**
 * A tree with every division drawn down: the window at the left stands above, the one at the right
 * below. Every window and every split keeps its id and its ratio, so a divider dragged there moves
 * the session's own split, and the tree itself, drawn again on a wider screen, has its windows side
 * by side with the ratios they were left at. The same reference for a tree that has none across,
 * and the same answer each time for the same tree.
 */
export function stackTree(tree: WindowNode): WindowNode {
  if (tree.type === 'leaf') return tree;
  const known = stackedTrees.get(tree);
  if (known !== undefined) return known;
  const first = stackTree(tree.first);
  const second = stackTree(tree.second);
  const stacked: WindowNode = tree.direction === 'column' && first === tree.first && second === tree.second
    ? tree
    : { ...tree, direction: 'column', first, second };
  stackedTrees.set(tree, stacked);
  return stacked;
}

/**
 * Projects a session for rendering. As it is, the plan carries the session's tree unchanged (same
 * reference); stacked, the same windows one below the other (`stackTree`); collapsed, which wins
 * over stacked, one synthetic window whose strip holds every open tab in depth-first window order,
 * each window's own strip order preserved, with focus carried over.
 */
export function projectSession(session: Session, options: { readonly collapsed: boolean; readonly stacked?: boolean }): RenderPlan {
  if (!options.collapsed) {
    const stacked = options.stacked === true;
    return { collapsed: false, stacked, tree: stacked ? stackTree(session.tree) : session.tree, focusedTabId: session.focusedTabId };
  }
  const windows = listWindows(session.tree);
  const tabIds = windows.flatMap((window) => window.tabIds);
  const strip: WindowLeaf = {
    type: 'leaf',
    id: COLLAPSED_WINDOW_ID,
    tabIds,
    activeTabId: collapsedActiveTab(session, windows, tabIds),
  };
  return { collapsed: true, stacked: false, tree: strip, focusedTabId: session.focusedTabId };
}

/**
 * The session's own window the collapsed strip stands for: the one holding the tab it shows, else
 * the first. The strip's id is the projection's alone; the session has no such window and refuses
 * an action that names it, which left the launcher and every drop of the collapsed strip doing
 * nothing. What the strip offers lands in this window instead: a tab opened from the launcher
 * joins the window of the tab in front, and a tab dropped on the strip's body moves there.
 *
 * The strip offers nothing that acts on a window as such. It shows no windows, so Close window
 * and Split are not drawn on it and no edge of its body splits (the window's `collapsed`,
 * `offeredDropZone`): closing "the window" closed the tabs that happened to share the window of
 * the tab in front, which the strip gave no way to tell apart from the others.
 */
export function collapsedHomeWindowId(session: Session): string {
  const windows = listWindows(session.tree);
  const shown = collapsedActiveTab(session, windows, windows.flatMap((window) => window.tabIds));
  const holder = shown === null ? null : windowHoldingTab(session.tree, shown);
  // A session's tree always holds a window; the empty id is unreachable and names none.
  return holder?.id ?? windows[0]?.id ?? '';
}

/** A window id of a render plan as the session knows it: the collapsed strip's becomes its home window's. */
export function sessionWindowId(session: Session, windowId: string): string {
  return windowId === COLLAPSED_WINDOW_ID ? collapsedHomeWindowId(session) : windowId;
}

/**
 * Where a tab dropped at `index` of the collapsed strip lands in the session's own windows: in the
 * window of the tab it was dropped on, at that tab's place, which is what the same drop on the same
 * tab does uncollapsed. Past the last tab it is the end of the last window that holds one.
 */
export function collapsedDropTarget(session: Session, index: number): { readonly toWindowId: string; readonly index?: number } {
  const windows = listWindows(session.tree);
  let before = Math.max(0, index);
  for (const window of windows) {
    if (before < window.tabIds.length) return { toWindowId: window.id, index: before };
    before -= window.tabIds.length;
  }
  const last = [...windows].reverse().find((window) => window.tabIds.length > 0) ?? windows[0];
  return { toWindowId: last?.id ?? '' };
}
