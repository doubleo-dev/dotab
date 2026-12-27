import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { openListItem, type OpenListItemArgs } from '../core/beside.ts';
import {
  createLinkGroupWithTab,
  driveLinkGroup,
  renameLinkGroup,
  rescopeLinkGroup,
  setTabLinkGroup,
  updateLinkGroup,
  type CreateLinkGroupArgs,
  type RescopeLinkGroupArgs,
} from '../core/linkGroups.ts';
import type { SessionStore } from '../core/persistence.ts';
import {
  closeOtherTabs,
  closeTab,
  closeWindow,
  createDefaultSession,
  focusTab,
  moveTab,
  moveTabIntoSplit,
  openTab,
  renameTab,
  repairSession,
  resizeWindow,
  setTabState,
  splitWindowEmpty,
  splitWindowWithTab,
  swapWindows,
  turnSplits,
  updateTabState,
  type MoveTabArgs,
  type MoveTabIntoSplitArgs,
  type OpenTabArgs,
  type Session,
  type SplitWindowWithTabArgs,
  type TabTypeLookup,
} from '../core/session.ts';
import type { SplitDirection, SplitKind } from '../core/windowTree.ts';
import type { TabTypeDefinition } from './types.ts';

/** A value, or the way to it from the value held now: what React's own setters take. */
export type Update<T> = T | ((previous: T) => T);

function resolve<T>(update: Update<T>, previous: T): T {
  return typeof update === 'function' ? (update as (previous: T) => T)(previous) : update;
}

/**
 * Everything a program does to its desk. The functions keep their identity for the life of the
 * provider, so they can be handed down, kept in effects and compared without a second thought;
 * `DotabHandle` adds the session they act on.
 */
export interface DotabActions<S = unknown, G = unknown> {
  /** Any pure operation over the session: one of the core's, or the program's own. */
  readonly dispatch: (operation: (session: Session<S, G>) => Session<S, G>) => void;
  readonly openTab: (args: OpenTabArgs<S>) => void;
  readonly closeTab: (tabId: string) => void;
  /**
   * Closes every other tab of the window holding this one, which is left in front and focused.
   * Optional, so an object of this type a program builds itself need not have it; the session
   * hook's always does, and the desk offers it only when it is there.
   */
  readonly closeOtherTabs?: (tabId: string) => void;
  readonly focusTab: (tabId: string) => void;
  readonly moveTab: (args: MoveTabArgs) => void;
  /** A tab dropped on a window's edge: the window splits and the tab takes the new half. */
  readonly moveTabIntoSplit: (args: MoveTabIntoSplitArgs) => void;
  /** Splits a window and opens a new tab alone in the new half: "open beside". */
  readonly splitWindowWithTab: (args: SplitWindowWithTabArgs<S>) => void;
  /**
   * An item of a list pressed: shown in the tab linked to the list, else opened beside the list and
   * linked to it, else opened as a tab. A surface calls its own tab's `openListItem`, for which the
   * desk measures itself. Optional, as `closeOtherTabs` is; the session hook's always has it.
   */
  readonly openListItem?: (args: OpenListItemArgs<S, G>) => void;
  /**
   * Splits a window with an empty one beside it, which invites its first tab. The split keeps its
   * direction, unless `kind` is `'follow'`: it then follows the shape of its room.
   */
  readonly splitWindow: (windowId: string, direction: SplitDirection, kind?: SplitKind) => void;
  readonly swapWindows: (sourceWindowId: string, targetWindowId: string) => void;
  readonly closeWindow: (windowId: string) => void;
  /**
   * Turns the divisions that follow the shape of their room, for a plane of that size; the desk
   * calls it as its plane changes. Optional, as `closeOtherTabs` is: without it nothing turns.
   */
  readonly turnSplits?: (args: { readonly plane: { readonly width: number; readonly height: number }; readonly stacked?: boolean }) => void;
  readonly resizeWindow: (splitId: string, ratio: number) => void;
  /** A title a person gives a tab; `null` brings back its type's own. */
  readonly renameTab: (tabId: string, title: string | null) => void;
  readonly setTabState: (tabId: string, state: Update<S>) => void;
  /** Joins the named group, or leaves the current one with `null`. */
  readonly setTabLinkGroup: (tabId: string, groupId: string | null) => void;
  readonly createLinkGroupWithTab: (args: CreateLinkGroupArgs<G>) => void;
  readonly renameLinkGroup: (groupId: string, name: string) => void;
  /** Drives the shared state of the group holding the tab; a tab in no group drives nothing. */
  readonly driveLinkGroup: (tabId: string, shared: Update<G>) => void;
  /** Points the group holding the tab at another thing; every member turns to it. */
  readonly rescopeLinkGroup: (args: RescopeLinkGroupArgs<S, G>) => void;
}

/** The one handle on the desk: the session and everything that changes it. */
export interface DotabHandle<S = unknown, G = unknown> extends DotabActions<S, G> {
  readonly session: Session<S, G>;
  readonly types: readonly TabTypeDefinition[];
  /**
   * The operations alone, in an object whose identity never changes while the handle's own follows
   * the session: what to hand a memoised component, or to depend on in an effect.
   */
  readonly actions: DotabActions<S, G>;
}

/**
 * What the session hook takes: the registry, where the session is kept, what it starts from, and
 * the program's own rule over it.
 */
export interface UseDotabSessionOptions<S = unknown, G = unknown> {
  /** The registry. Keep its identity between renders (define it outside the component). */
  readonly types: readonly TabTypeDefinition[];
  /**
   * Where the session is kept between visits (`createLocalStorageStore('myapp.desk.v1')`). Read
   * once, when the hook mounts, and written after every change. Without one the desk lives as long
   * as the page.
   */
  readonly store?: SessionStore<S, G> | null;
  /**
   * The session to start from when the store holds none: a first visit's arrangement, or what an
   * older format of the program's own is migrated to. Called when the hook mounts, before anything
   * is written to the store, so it may read an older stored value itself; it must be pure (React
   * may call it twice in development). Whatever it returns is repaired before use; `null` starts
   * from one empty window.
   */
  readonly initialSession?: () => Session<S, G> | null | undefined;
  /**
   * A rule of the program's own that must hold after every operation (a panel that follows a tab,
   * a tab that must always be open). Given the session an operation produced, it returns the same
   * reference when the rule already holds.
   */
  readonly reconcile?: (session: Session<S, G>) => Session<S, G>;
  /** The palette a new link group is named from when the call names none (`CreateLinkGroupArgs.palette`), asked as the group is made, by the link control or beside a list. */
  readonly linkGroupPalette?: () => CreateLinkGroupArgs['palette'];
  /** Called after every change, with the session as it now stands. */
  readonly onChange?: (session: Session<S, G>) => void;
}

/** Before paint in a browser; where there is no document (a server render) a plain effect, which never runs there. */
const useCommitEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

/** The session the hook starts from: the store's, else the program's own start, else a default. */
function initialLoad<S, G>(options: UseDotabSessionOptions<S, G>): Session<S, G> {
  const stored = options.store?.load() ?? null;
  // A stored session was repaired by its decoder; one made by the program is repaired here.
  const started = stored ?? repairSession(options.initialSession?.() ?? createDefaultSession<S, G>());
  return options.reconcile ? options.reconcile(started) : started;
}

/**
 * The single hook owning the session: the only place the value is held and the only writer of
 * its store. Components never apply a session operation themselves: they receive this handle
 * (or callbacks bound to it) and dispatch, which is what keeps the rendering layer thin.
 *
 * `DotabProvider` calls it once for a whole program; call it directly only to compose a desk of
 * your own from the lower-level components.
 */
export function useDotabSession<S = unknown, G = unknown>(options: UseDotabSessionOptions<S, G>): DotabHandle<S, G> {
  const [session, setStoredSession] = useState<Session<S, G>>(() => initialLoad(options));

  // The newest options, read by the operations at the time they run: the dispatchers below keep
  // their identity however often the program hands in a new registry or a new `reconcile`.
  const latest = useRef(options);
  useCommitEffect(() => {
    latest.current = options;
  });

  const lookup = useCallback<TabTypeLookup>(
    (typeId) => latest.current.types.find((type) => type.id === typeId),
    [],
  );

  const dispatch = useCallback(
    (operation: (previous: Session<S, G>) => Session<S, G>) =>
      setStoredSession((previous) => {
        const next = operation(previous);
        if (next === previous) return previous;
        return latest.current.reconcile ? latest.current.reconcile(next) : next;
      }),
    [],
  );

  // Saved after every change, and once on mount: that first save is what writes a migrated or a
  // repaired session under the store's key.
  const { store } = options;
  useEffect(() => {
    store?.save(session);
    latest.current.onChange?.(session);
  }, [session, store]);

  const actions = useMemo<DotabActions<S, G>>(() => ({
    dispatch,
    openTab: (args) => dispatch((prev) => openTab(prev, args, lookup)),
    closeTab: (tabId) => dispatch((prev) => closeTab(prev, { tabId })),
    closeOtherTabs: (tabId) => dispatch((prev) => closeOtherTabs(prev, { tabId })),
    focusTab: (tabId) => dispatch((prev) => focusTab(prev, { tabId })),
    moveTab: (args) => dispatch((prev) => moveTab(prev, args)),
    moveTabIntoSplit: (args) => dispatch((prev) => moveTabIntoSplit(prev, args)),
    splitWindowWithTab: (args) => dispatch((prev) => splitWindowWithTab(prev, args, lookup)),
    openListItem: (args) => {
      const palette = latest.current.linkGroupPalette?.();
      dispatch((prev) => openListItem(prev, { palette, ...args }, lookup));
    },
    splitWindow: (windowId, direction, kind) => dispatch((prev) => splitWindowEmpty(prev, { windowId, direction, kind })),
    swapWindows: (sourceWindowId, targetWindowId) =>
      dispatch((prev) => swapWindows(prev, { sourceWindowId, targetWindowId })),
    turnSplits: (args) => dispatch((prev) => turnSplits(prev, args)),
    closeWindow: (windowId) => dispatch((prev) => closeWindow(prev, { windowId })),
    resizeWindow: (splitId, ratio) => dispatch((prev) => resizeWindow(prev, { splitId, ratio })),
    renameTab: (tabId, title) => dispatch((prev) => renameTab(prev, { tabId, title })),
    setTabState: (tabId, state) =>
      dispatch((prev) =>
        typeof state === 'function'
          ? updateTabState(prev, { tabId, update: (held) => resolve(state, held) })
          : setTabState(prev, { tabId, state }),
      ),
    setTabLinkGroup: (tabId, groupId) => dispatch((prev) => setTabLinkGroup(prev, { tabId, groupId })),
    createLinkGroupWithTab: (args) => {
      const palette = latest.current.linkGroupPalette?.();
      dispatch((prev) => createLinkGroupWithTab(prev, { palette, ...args }));
    },
    renameLinkGroup: (groupId, name) => dispatch((prev) => renameLinkGroup(prev, { groupId, name })),
    driveLinkGroup: (tabId, shared) =>
      dispatch((prev) =>
        typeof shared === 'function'
          ? updateLinkGroup(prev, { tabId, update: (held) => resolve(shared, held) })
          : driveLinkGroup(prev, { tabId, shared }),
      ),
    rescopeLinkGroup: (args) => dispatch((prev) => rescopeLinkGroup(prev, args)),
  }), [dispatch, lookup]);

  const { types } = options;
  return useMemo(() => ({ ...actions, actions, session, types }), [actions, session, types]);
}
