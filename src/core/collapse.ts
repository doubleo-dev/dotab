/**
 * The collapse projection: collapse, never feature removal. Below the breakpoint the desk
 * renders every open tab in ONE window strip; above it, the session's own split tree renders
 * as it is. Both are pure projections of the same immutable session: collapsing never mutates
 * the tree, so widening restores every split and ratio simply by projecting again. The
 * breakpoint itself lives with the renderer (a `matchMedia` hook); this module only ever sees
 * the boolean.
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
 * What the desk draws: the session's own tree, or the one strip that stands for it under the
 * breakpoint.
 */
export interface RenderPlan {
  readonly collapsed: boolean;
  /** The session's own tree uncollapsed (same reference); one synthetic window when collapsed. */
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

/**
 * Projects a session for rendering. Uncollapsed, the plan carries the session's tree unchanged
 * (same reference); collapsed, it carries one synthetic window whose strip holds every open tab
 * in depth-first window order, each window's own strip order preserved, with focus carried over.
 */
export function projectSession(session: Session, options: { readonly collapsed: boolean }): RenderPlan {
  if (!options.collapsed) {
    return { collapsed: false, tree: session.tree, focusedTabId: session.focusedTabId };
  }
  const windows = listWindows(session.tree);
  const tabIds = windows.flatMap((window) => window.tabIds);
  const strip: WindowLeaf = {
    type: 'leaf',
    id: COLLAPSED_WINDOW_ID,
    tabIds,
    activeTabId: collapsedActiveTab(session, windows, tabIds),
  };
  return { collapsed: true, tree: strip, focusedTabId: session.focusedTabId };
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
