import type { ReactNode } from 'react';

import type { TabRecord } from '../core/session.ts';
import type { WindowLayout, WindowSlot } from '../core/windowTree.ts';
import { TabVisibleProvider } from './tab.tsx';
import { tabElementIds } from './types.ts';
import { planeRectStyle } from './WindowPlane.tsx';

/**
 * What the layer of tab bodies takes: the layout, the tabs, each window's header height, and how
 * to draw a tab's surface.
 */
export interface TabBodyLayerProps {
  readonly layout: WindowLayout;
  readonly tabs: readonly TabRecord[];
  /**
   * Each window's measured header height in pixels, by window id. A window not measured yet
   * falls back to the stylesheet's `--dotab-window-header-height`.
   */
  readonly headerHeights: ReadonlyMap<string, number>;
  /** The tab's surface, provided by the desk so this layer knows nothing of surfaces. */
  readonly renderTabBody: (tab: TabRecord, windowId: string) => ReactNode;
  /**
   * The session's focused tab. The body in front of the window holding it carries
   * `dotab-tab-body--focused`: the one body printed, and what a program's print rules hang on.
   */
  readonly focusedTabId?: string | null;
  /**
   * The desk's prefix of element ids: each body is then a `tabpanel` with an id of its own, named
   * by its tab on the strip (`tabElementIds`). Without one a body has no id and no role.
   */
  readonly idPrefix?: string;
}

/**
 * Every open tab's body, in ONE flat list keyed by the tab's id and positioned over the body of
 * the window holding it: that window's slot below its header. A tab moved to another window, a
 * window split or a sibling closed changes only the rectangle of this element, never its place
 * in the list, so the surface inside keeps its state. Nested inside its window, the body would be
 * remounted whenever the tab or its window moved in the tree.
 *
 * EVERY tab in every window stays mounted; the inactive ones are hidden. Rendering only the
 * active tab would unmount all the others, and React discards an unmounted subtree's state, so
 * leaving a tab and coming back would reset everything the person had set up (an expanded tree,
 * a filter, a half-filled form, a scroll position). Hidden rather than destroyed, the tab is
 * exactly as it was left. A surface must measure its geometry in event handlers or observers,
 * never once at mount: a `display: none` pane has no size. Each body is told whether it is the
 * shown one (`useTabVisible`), so a hidden surface can pause its own timers and fetches without
 * being unmounted.
 *
 * The list follows the order of the open tab records, which only ever grows at the end or loses
 * an entry, so moving a tab between windows never moves its element among its siblings either
 * (a moved element would lose its scroll position). Presentation only: the model is imported as
 * types alone.
 */
export function TabBodyLayer({ layout, tabs, headerHeights, renderTabBody, focusedTabId = null, idPrefix }: TabBodyLayerProps) {
  const slotOfTab = new Map<string, WindowSlot>();
  for (const slot of layout.windows) {
    for (const tabId of slot.window.tabIds) {
      if (!slotOfTab.has(tabId)) slotOfTab.set(tabId, slot);
    }
  }
  const focusedSlot = focusedTabId === null ? undefined : slotOfTab.get(focusedTabId);
  // A record id seen twice would give two siblings one key; the first record is the one shown,
  // exactly as every lookup by id resolves it.
  const placed = new Set<string>();
  return (
    <>
      {tabs.map((tab) => {
        const slot = slotOfTab.get(tab.id);
        if (!slot || placed.has(tab.id)) return null;
        placed.add(tab.id);
        const header = headerHeights.get(slot.id);
        const shown = tab.id === slot.window.activeTabId;
        const focused = shown && slot === focusedSlot;
        const ids = idPrefix === undefined ? null : tabElementIds(idPrefix, tab.id);
        return (
          <div
            key={tab.id}
            className={`dotab-tab-body${focused ? ' dotab-tab-body--focused' : ''}`}
            data-tab-id={tab.id}
            id={ids?.body}
            role={ids ? 'tabpanel' : undefined}
            aria-labelledby={ids?.tab}
            hidden={!shown}
            style={planeRectStyle(slot.rect, header === undefined ? 'var(--dotab-window-header-height)' : `${header}px`)}
          >
            <div className="dotab-tab-body__pane">
              <TabVisibleProvider visible={shown}>{renderTabBody(tab, slot.id)}</TabVisibleProvider>
            </div>
          </div>
        );
      })}
    </>
  );
}
