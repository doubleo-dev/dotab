import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import type { OpenListItemArgs } from '../core/beside.ts';
import type { CreateLinkGroupArgs, RescopeLinkGroupArgs } from '../core/linkGroups.ts';
import type { LinkGroup, OpenTabArgs, SplitWindowWithTabArgs, TabRecord } from '../core/session.ts';
import { useDotabEnvironment, useTopics } from './context.tsx';
import type { TabTypeDefinition } from './types.ts';
import type { Update } from './useDotabSession.ts';

/**
 * What a tab's surface may know and do about ITS OWN tab. Surfaces render without props from the
 * registry, so the desk hands each body its tab record and its dispatches through this context;
 * a surface reaches the rest of the desk only through what is offered here.
 */
export interface TabHandle<S = unknown, G = unknown> {
  readonly tab: TabRecord<S>;
  /** The tab's type as the registry declares it, or `null` for a type this build does not register. */
  readonly type: TabTypeDefinition | null;
  /** The window holding the tab. */
  readonly windowId: string;

  /** Replaces this tab's state, which survives a reload with the tab. An equal value changes nothing. */
  readonly setState: (state: Update<S>) => void;
  /** A title of the tab's own; `null` brings back its type's. */
  readonly setTitle: (title: string | null) => void;
  readonly close: () => void;
  readonly focus: () => void;

  /** Every link group of the desk, for a control that offers them. */
  readonly linkGroups: readonly LinkGroup<G>[];
  /** The group this tab is in, or `null`. */
  readonly linkGroup: LinkGroup<G> | null;
  /** Joins the named group, or leaves the current one with `null`. */
  readonly joinLinkGroup: (groupId: string | null) => void;
  /** Makes a fresh named group holding this tab alone, for others to join. */
  readonly createLinkGroup: (args: Omit<CreateLinkGroupArgs<G>, 'tabId'>) => void;
  /** Renames any group by id: the names are a person's to give, and they are persisted. */
  readonly renameLinkGroup: (groupId: string, name: string) => void;
  /**
   * Drives the shared state of this tab's group: every other member follows. Call it without
   * asking whether the tab is linked: unlinked, it does nothing.
   */
  readonly driveLinkGroup: (shared: Update<G>) => void;
  /** Points this tab's group at another thing; every member turns to it. */
  readonly rescopeLinkGroup: (args: Omit<RescopeLinkGroupArgs<S, G>, 'tabId'>) => void;

  /** Opens another tab, in this tab's window unless a window is named. */
  readonly openTab: (args: OpenTabArgs<S>) => void;
  /** Splits this tab's window and opens another tab alone in the new half. */
  readonly openBeside: (args: Omit<SplitWindowWithTabArgs<S>, 'windowId' | 'direction'> & {
    readonly direction?: SplitWindowWithTabArgs['direction'];
  }) => void;
  /**
   * An item of the list this tab shows, pressed: it shows in the tab linked to this one, else opens
   * beside this tab and is linked to it, else (no room, a collapsed desk, `beside: false`) opens as
   * a tab in this window. The desk measures itself; see `pressListItem` for the rule. `I` is the
   * state of the item's tab, which need not be of this tab's shape.
   */
  readonly openListItem: <I = S>(args: Omit<OpenListItemArgs<I, G>, 'tabId' | 'plane' | 'collapsed' | 'stacked'>) => void;
}

const TabContext = createContext<TabHandle | null>(null);
/** The tab's id alone, for what must not render again whenever the tab's record changes. */
const TabIdContext = createContext<string | null>(null);

/**
 * Hands a surface its tab's handle. The desk mounts one around every tab body; a desk composed by
 * hand does the same.
 */
export function TabProvider({ value, children }: { readonly value: TabHandle; readonly children: ReactNode }) {
  return (
    <TabIdContext.Provider value={value.tab.id}>
      <TabContext.Provider value={value}>{children}</TabContext.Provider>
    </TabIdContext.Provider>
  );
}

/** The current tab's handle. Throws outside a tab body: a surface has no meaning without its tab. */
export function useTab<S = unknown, G = unknown>(): TabHandle<S, G> {
  const value = useContext(TabContext);
  if (!value) throw new Error('useTab must be used inside a tab of the desk');
  return value as unknown as TabHandle<S, G>;
}

/**
 * The current tab's handle, or `null` outside one: for a component that renders BOTH ways (a
 * page of its own today, the same page inside a tab) and adjusts rather than requires.
 */
export function useTabOptional<S = unknown, G = unknown>(): TabHandle<S, G> | null {
  return useContext(TabContext) as unknown as TabHandle<S, G> | null;
}

/* ── Visibility ──────────────────────────────────────────────────────────────────────────────── */

/**
 * Whether the tab a surface sits in is the one its window shows. Every open tab stays mounted,
 * so a hidden tab's timers and fetches would otherwise go on running for nobody: a surface that
 * polls reads this and pauses. Outside a desk (a test, a page of its own) the default is visible.
 */
const TabVisibleContext = createContext(true);

/** Tells the surfaces below whether their tab is the one its window shows. */
export function TabVisibleProvider({ visible, children }: { readonly visible: boolean; readonly children: ReactNode }) {
  return <TabVisibleContext.Provider value={visible}>{children}</TabVisibleContext.Provider>;
}

function documentVisible(): boolean {
  return typeof document === 'undefined' || document.visibilityState !== 'hidden';
}

/** True while the tab is its window's active one AND the browser tab itself is showing. */
export function useTabVisible(): boolean {
  const tabVisible = useContext(TabVisibleContext);
  const [pageVisible, setPageVisible] = useState(documentVisible);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const update = () => setPageVisible(documentVisible());
    document.addEventListener('visibilitychange', update);
    update();
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  return tabVisible && pageVisible;
}

/* ── Tabs that follow each other ─────────────────────────────────────────────────────────────── */

/**
 * State the tabs of a link group share while the page lives: one tab scrolls and the others
 * scroll with it, at once. It is like `useState`, except that every member of the tab's group
 * that names the same `key` holds the same value; a tab in no group holds its own. Nothing of it
 * is persisted (what should outlive a reload goes through `driveLinkGroup`).
 *
 * Nothing jumps under the person's hand: the first tab of a group gives the group the value it
 * holds, a tab that joins later takes up the group's, and a tab that leaves keeps what it last
 * showed. The third value says whether the state is shared right now.
 */
export function useLinkedState<T>(key: string, initial: T): readonly [T, (value: Update<T>) => void, boolean] {
  const { linked } = useDotabEnvironment();
  const channel = useTab().linkGroup?.id ?? null;

  const read = useCallback(
    () => (channel === null ? undefined : linked.get(channel, key)),
    [linked, channel, key],
  );
  const held = useSyncExternalStore(linked.subscribe, read, read);
  const shared = channel !== null && held !== undefined;

  // The first `initial` is the one kept: a caller may build it afresh on every render.
  const [own, setOwn] = useState<T>(() => initial);
  // While the group holds a value the tab's own shadows it, so that leaving the group keeps what
  // was last shown. Set during render, which React runs again at once, before anything is drawn.
  if (shared && !Object.is(own, held)) setOwn(() => held as T);

  // A group nobody has given a value yet takes this tab's: making a group, or joining an empty
  // one, moves nothing.
  useEffect(() => {
    if (channel !== null && linked.get(channel, key) === undefined) linked.set(channel, key, own);
    // On joining a group, with the value held at that moment; later changes go through `set`.
  }, [linked, channel, key]);

  const value = shared ? (held as T) : own;
  const set = useCallback(
    (update: Update<T>) => {
      if (channel === null) {
        setOwn(update);
        return;
      }
      const current = linked.get(channel, key);
      const previous = current === undefined ? own : (current as T);
      linked.set(channel, key, typeof update === 'function' ? (update as (previous: T) => T)(previous) : update);
    },
    [linked, channel, key, own],
  );
  return [value, set, channel !== null];
}

/**
 * How many times `topic` has been announced: a reason to read again. A surface puts it among the
 * dependencies of the effect that fetches what it shows, and reads again by itself when any
 * other tab (or the program) announces the topic. `null` names no topic and stays 0.
 */
export function useTopicVersion(topic: string | null): number {
  const topics = useTopics();
  const read = useCallback(() => (topic === null ? 0 : topics.version(topic)), [topics, topic]);
  return useSyncExternalStore(topics.subscribe, read, read);
}

/** The way to say "these changed": every tab reading one of the topics reads again. */
export function useAnnounce(): (...topics: readonly string[]) => void {
  return useTopics().announce;
}

/** The topic the top bar's refresh button announces. */
export const REFRESH_TOPIC = 'dotab:refresh';

/**
 * The topic on which one tab is asked to read again: announced by a program's `RefreshTab` hook
 * (`topics.announce(tabRefreshTopic(tab.id))`), it raises `useRefresh().generation` inside that tab alone.
 */
export function tabRefreshTopic(tabId: string): string {
  return `${REFRESH_TOPIC}:${tabId}`;
}

/**
 * The global refresh: one counter the whole interface shares. The top bar's refresh button raises
 * it and every data call that depends on `generation` reads again, whatever tab or window it sits
 * in. A page that missed an event (a sleeping laptop, a lost stream) comes back current without a
 * reload of the browser, which would drop whatever the desk holds unsaved.
 *
 * Inside a tab the counter is raised too when that tab alone is asked to read again
 * (`tabRefreshTopic`), so one dependency serves both.
 */
export function useRefresh(): { readonly generation: number; readonly refresh: () => void } {
  const topics = useTopics();
  const tabId = useContext(TabIdContext);
  const everywhere = useTopicVersion(REFRESH_TOPIC);
  const here = useTopicVersion(tabId === null ? null : tabRefreshTopic(tabId));
  const refresh = useCallback(() => topics.announce(REFRESH_TOPIC), [topics]);
  return { generation: everywhere + here, refresh };
}
