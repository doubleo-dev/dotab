/**
 * The session model: one immutable value holding everything the desk is. The window tree
 * (`windowTree.ts`), the open tab records, the link groups and the focused tab. Every mutation is
 * a pure `(session, args) => Session` operation here, so the whole behaviour is tested directly
 * under `node --test`; the rendering layer only ever dispatches these operations and never
 * derives state of its own.
 *
 * ## What a tab holds is the program's own
 *
 * A tab record carries a `state` the model never looks into: what the tab is bound to and how it
 * shows it (a document id, a cursor, a filter). The program names its shape with the `S` type
 * parameter and guards it on load (`persistence.ts`). Keep it plain data: it is compared
 * structurally and written to storage as JSON. A link group's `shared` value is the same kind of
 * thing, held by the group for its members (`linkGroups.ts`).
 *
 * ## The session always holds at least one window, and never an emptied one beside another
 *
 * The tree is never `null`: closing the last window leaves one fresh empty window, whose inline
 * launcher is the empty desk's invitation. A window whose last tab closes or is dragged away
 * while it has a sibling leaves the desk at once and the sibling takes its space. The inline
 * launcher appears only in the lone window of an empty desk and in a window just split open,
 * never in a window that has merely run out of tabs.
 *
 * ## Ids are minted clear of the session they join
 *
 * The tab and window counters are module state and restart at 1 on every page load, while a
 * persisted session carries ids minted in earlier sessions. Every fresh id is therefore checked
 * against the session it joins (`generateTabId`, and the tree's own minting in `windowTree.ts`):
 * a collision would make a new tab answer to an existing tab's id, so the launcher's choice would
 * show another tab's surface, or merely focus the tab already open.
 */

import { sameValue } from './equality.ts';
import {
  addTabToWindow,
  adoptEarlierSplits,
  createInitialWindowTree,
  findWindow,
  followShape,
  listWindows,
  mapWindows,
  moveTabBetweenWindows,
  removeTabFromWindow,
  reorderTabInWindow,
  repairNodeIds,
  resizeSplit,
  setActiveTab,
  siblingOf,
  splitWindow as splitTreeWindow,
  swapWindows as swapTreeWindows,
  closeWindow as closeTreeWindow,
  windowHoldingTab,
  type SplitDirection,
  type SplitKind,
  type SplitPlacement,
  type WindowNode,
} from './windowTree.ts';

/** The version of the session's shape. A stored session of another version does not decode. */
export const SESSION_VERSION = 1;

/**
 * One open tab. `title` is a title a person gave the tab, `null` meaning the tab type's own
 * title, which is kept out of the model so the pure session never touches a dictionary.
 */
export interface TabRecord<S = unknown> {
  readonly id: string;
  readonly typeId: string;
  readonly title: string | null;
  /** What the tab shows and how; the program's own plain data. `null` when it holds none. */
  readonly state: S;
}

/**
 * A link group: a named set of tabs that move together. Its members are tab ids; `shared` is the
 * state they hold in common, which any member may drive and every other member follows. The name
 * is a person's to change and `paletteIndex` is the palette entry tinting the members' strip
 * badges. The operations over this type live in `linkGroups.ts`; the session only holds the value.
 */
export interface LinkGroup<G = unknown> {
  readonly id: string;
  readonly name: string;
  readonly paletteIndex: number;
  /**
   * What the group is over (one document, one dataset), or `null` for a group anything may join.
   * A tab over something else does not belong in it; see `canJoinLinkGroup`.
   */
  readonly scope: string | null;
  readonly members: readonly string[];
  readonly shared: G;
}

/**
 * Everything the desk is: the window tree, the open tabs, the link groups and the focused tab.
 * Immutable: every operation answers a new session, or the same one when nothing changed.
 */
export interface Session<S = unknown, G = unknown> {
  readonly version: typeof SESSION_VERSION;
  readonly tree: WindowNode;
  readonly tabs: readonly TabRecord<S>[];
  readonly linkGroups: readonly LinkGroup<G>[];
  readonly focusedTabId: string | null;
}

/** What the session operations need to know of a tab type. */
export interface TabTypeRule {
  /**
   * Whether several tabs of this type may be open at once. A single-instance type (the default)
   * reopens by focusing its existing tab.
   */
  readonly multiInstance?: boolean;
  /** The state a new tab of this type starts with when the caller gives none. */
  readonly initialState?: () => unknown;
}

/** The registry as the model sees it: a type's rule, or nothing for an id nobody registered. */
export type TabTypeLookup = (typeId: string) => TabTypeRule | null | undefined;

/** A lookup over a list of definitions, each carrying its `id`. */
export function lookupTabTypes(types: readonly (TabTypeRule & { readonly id: string })[]): TabTypeLookup {
  const byId = new Map(types.map((type) => [type.id, type]));
  return (typeId) => byId.get(typeId);
}

let nextTabId = 1;

/** Exposed only so tests can reset the counter between cases; not part of the API callers rely on. */
export function resetTabIdCounterForTests(): void {
  nextTabId = 1;
}

/** The next `tab-N` not already used by a tab record or a window strip of `session`. */
function generateTabId(session: Session): string {
  const taken = new Set(session.tabs.map((tab) => tab.id));
  for (const window of listWindows(session.tree)) for (const id of window.tabIds) taken.add(id);
  let id = `tab-${nextTabId}`;
  nextTabId += 1;
  while (taken.has(id)) {
    id = `tab-${nextTabId}`;
    nextTabId += 1;
  }
  return id;
}

/**
 * Drops window `windowId` from `tree` when its strip is empty and it has a sibling to take its
 * space; the lone window of the tree stays, empty, as the desk's invitation. Returns the tree
 * unchanged (same reference) otherwise.
 */
function collapseIfEmptied(tree: WindowNode, windowId: string): WindowNode {
  if (tree.type === 'leaf') return tree;
  const window = findWindow(tree, windowId);
  if (!window || window.tabIds.length > 0) return tree;
  return closeTreeWindow(tree, windowId) ?? tree;
}

/** The first tab shown anywhere in `node`, depth-first: where focus lands when a window goes. */
function firstActiveTabIn(node: WindowNode | null): string | null {
  if (node === null) return null;
  return listWindows(node).find((leaf) => leaf.activeTabId !== null)?.activeTabId ?? null;
}

/** A fresh session: one empty window, no tabs, no groups, nothing focused. */
export function createDefaultSession<S = unknown, G = unknown>(): Session<S, G> {
  return {
    version: SESSION_VERSION,
    tree: createInitialWindowTree(),
    tabs: [],
    linkGroups: [],
    focusedTabId: null,
  };
}

/** The record of an open tab, or `null`. */
export function findTab<S, G>(session: Session<S, G>, tabId: string): TabRecord<S> | null {
  return session.tabs.find((tab) => tab.id === tabId) ?? null;
}

/** The window a new tab lands in: the one asked for, else the focused tab's, else the first. */
function resolveTargetWindowId(session: Session, windowId: string | undefined): string | null {
  if (windowId !== undefined) return findWindow(session.tree, windowId)?.id ?? null;
  if (session.focusedTabId !== null) {
    const holder = windowHoldingTab(session.tree, session.focusedTabId);
    if (holder) return holder.id;
  }
  return listWindows(session.tree)[0]?.id ?? null;
}

/** Focus an existing tab: the session focus moves and its window's strip activates it. */
function focusExisting<S, G>(session: Session<S, G>, tabId: string): Session<S, G> {
  const holder = windowHoldingTab(session.tree, tabId);
  if (!holder) return session;
  const tree = setActiveTab(session.tree, holder.id, tabId);
  if (tree === session.tree && session.focusedTabId === tabId) return session;
  return { ...session, tree, focusedTabId: tabId };
}

/** The record of a new tab: the state asked for, else the type's own starting state, else `null`. */
function newTabRecord<S>(session: Session, rule: TabTypeRule, args: OpenTabArgs<S>): TabRecord<S> {
  const state = args.state !== undefined ? args.state : ((rule.initialState?.() ?? null) as S);
  return { id: generateTabId(session), typeId: args.typeId, title: args.title ?? null, state };
}

/** What `openTab` takes: the type, and optionally the window, the state and a title. */
export interface OpenTabArgs<S = unknown> {
  readonly typeId: string;
  /** The window whose "+" was clicked; defaults to the focused tab's window, else the first. */
  readonly windowId?: string;
  /**
   * What the tab is to show. Omitted, a new tab starts with its type's `initialState`, and a
   * single-instance type's open tab comes forward as it is; given, that tab is handed it.
   */
  readonly state?: S;
  readonly title?: string | null;
}

/**
 * Opens a tab of `typeId` in the target window and focuses it. Reopening a single-instance type
 * focuses the existing tab instead of duplicating it, and hands it the state asked for when there
 * is one: an intent that names a subject must not land on whatever the tab happened to show. An
 * unregistered type is a no-op (same reference): the launcher never offers one, and the model
 * refuses rather than hold a tab no surface can render.
 */
export function openTab<S, G>(session: Session<S, G>, args: OpenTabArgs<S>, types: TabTypeLookup): Session<S, G> {
  const rule = types(args.typeId);
  if (!rule) return session;

  if (rule.multiInstance !== true) {
    const existing = session.tabs.find((tab) => tab.typeId === args.typeId);
    if (existing) {
      const focused = focusExisting(session, existing.id);
      return args.state !== undefined ? setTabState(focused, { tabId: existing.id, state: args.state }) : focused;
    }
  }

  const targetWindowId = resolveTargetWindowId(session, args.windowId);
  if (targetWindowId === null) return session;

  const tab = newTabRecord(session, rule, args);
  return {
    ...session,
    tree: addTabToWindow(session.tree, targetWindowId, tab.id),
    tabs: [...session.tabs, tab],
    focusedTabId: tab.id,
  };
}

/** The link groups once `removed` tabs have left them: membership stripped, emptied groups pruned. */
function groupsWithout<G>(groups: readonly LinkGroup<G>[], removed: ReadonlySet<string>): readonly LinkGroup<G>[] {
  if (!groups.some((group) => group.members.some((member) => removed.has(member)))) return groups;
  return groups
    .map((group) =>
      group.members.some((member) => removed.has(member))
        ? { ...group, members: group.members.filter((member) => !removed.has(member)) }
        : group,
    )
    .filter((group) => group.members.length > 0);
}

/**
 * Closes a tab: its record goes, its link-group membership is stripped and a group thereby
 * emptied is pruned. A window emptied by the close leaves the desk when it has a sibling (the
 * sibling takes its space); the lone window of the desk stays, empty. If the closed tab was
 * focused, focus falls to the tab its window activated in its stead, or, when the window went
 * with it, to the first tab its sibling shows, else the first shown anywhere, or `null` when none
 * is left.
 */
export function closeTab<S, G>(session: Session<S, G>, args: { readonly tabId: string }): Session<S, G> {
  const tab = findTab(session, args.tabId);
  if (!tab) return session;

  const holder = windowHoldingTab(session.tree, args.tabId);
  const sibling = holder ? siblingOf(session.tree, holder.id) : null;
  const removed = holder ? removeTabFromWindow(session.tree, holder.id, args.tabId) : session.tree;
  const tree = holder ? collapseIfEmptied(removed, holder.id) : removed;
  const collapsed = tree !== removed;

  let focusedTabId = session.focusedTabId;
  if (focusedTabId === args.tabId) {
    focusedTabId = collapsed
      ? firstActiveTabIn(sibling) ?? firstActiveTabIn(tree)
      : holder ? findWindow(tree, holder.id)?.activeTabId ?? null : null;
  }

  return {
    ...session,
    tree,
    tabs: session.tabs.filter((record) => record.id !== args.tabId),
    linkGroups: groupsWithout(session.linkGroups, new Set([args.tabId])),
    focusedTabId,
  };
}

/**
 * Closes every other tab of the window holding `tabId`, which is left in front and focused: their
 * records go, their link-group memberships are stripped and groups thereby emptied are pruned. A
 * no-op (same reference) for a tab that is not open or is its window's only one.
 */
export function closeOtherTabs<S, G>(session: Session<S, G>, args: { readonly tabId: string }): Session<S, G> {
  const holder = windowHoldingTab(session.tree, args.tabId);
  if (!holder || !findTab(session, args.tabId) || holder.tabIds.length <= 1) return session;
  const removed = new Set(holder.tabIds.filter((id) => id !== args.tabId));
  const tree = mapWindows(session.tree, (leaf) => (leaf.id === holder.id ? { ...leaf, tabIds: [args.tabId], activeTabId: args.tabId } : leaf));
  return {
    ...session,
    tree,
    tabs: session.tabs.filter((record) => !removed.has(record.id)),
    linkGroups: groupsWithout(session.linkGroups, removed),
    focusedTabId: args.tabId,
  };
}

/** Focuses a tab (session focus plus its window's strip). Unknown tabs are a no-op. */
export function focusTab<S, G>(session: Session<S, G>, args: { readonly tabId: string }): Session<S, G> {
  if (!findTab(session, args.tabId)) return session;
  return focusExisting(session, args.tabId);
}

/** What `moveTab` takes: the tab, the window it goes to, and its place on that strip. */
export interface MoveTabArgs {
  readonly tabId: string;
  readonly toWindowId: string;
  /** Strip position in the target window; the end when omitted. */
  readonly index?: number;
}

/**
 * Moves a tab into another window (where it becomes the active tab), or reorders it within its
 * own window when `toWindowId` is the window it is already in and an `index` is given. A source
 * window emptied by the move leaves the desk, exactly as `closeTab` collapses it. All the
 * tree-level no-op rules apply (same reference back).
 */
export function moveTab<S, G>(session: Session<S, G>, args: MoveTabArgs): Session<S, G> {
  const holder = windowHoldingTab(session.tree, args.tabId);
  if (!holder) return session;
  const moved =
    holder.id === args.toWindowId
      ? args.index === undefined
        ? session.tree
        : reorderTabInWindow(session.tree, holder.id, args.tabId, args.index)
      : moveTabBetweenWindows(session.tree, args.tabId, holder.id, args.toWindowId, args.index);
  if (moved === session.tree) return session;
  const tree = holder.id === args.toWindowId ? moved : collapseIfEmptied(moved, holder.id);
  return { ...session, tree };
}

/**
 * What `moveTabIntoSplit` takes: the tab, the window it was dropped on, and the side of it the new
 * half opens on.
 */
export interface MoveTabIntoSplitArgs {
  readonly tabId: string;
  /** The window whose edge the tab was dropped on. */
  readonly windowId: string;
  readonly direction: SplitDirection;
  readonly placement: SplitPlacement;
  /** Whether the split keeps `direction` (`'held'`, the default) or follows the shape of its room (`'follow'`). */
  readonly kind?: SplitKind;
}

/**
 * The drag-a-tab-to-an-edge gesture: splits `windowId` and moves `tabId` alone into the new half
 * (left or above with `placement: 'before'`, right or below with `'after'`), focused. The tab's
 * source window, emptied by the move, leaves the desk as in `moveTab`. A no-op (same reference)
 * when either window is missing, and when the tab is its own window's only tab dropped on that
 * window: the split would hold an empty half and the tab, and collapse straight back.
 */
export function moveTabIntoSplit<S, G>(session: Session<S, G>, args: MoveTabIntoSplitArgs): Session<S, G> {
  const holder = windowHoldingTab(session.tree, args.tabId);
  const target = findWindow(session.tree, args.windowId);
  if (!holder || !target) return session;
  if (holder.id === target.id && holder.tabIds.length === 1) return session;
  let tree = removeTabFromWindow(session.tree, holder.id, args.tabId);
  if (holder.id !== target.id) tree = collapseIfEmptied(tree, holder.id);
  tree = splitTreeWindow(tree, args.windowId, args.direction, [args.tabId], args.placement, args.kind);
  return { ...session, tree, focusedTabId: args.tabId };
}

/**
 * What `splitWindowWithTab` takes: the window to split, the side, and the tab to open in the new
 * half.
 */
export interface SplitWindowWithTabArgs<S = unknown> {
  readonly windowId: string;
  readonly direction: SplitDirection;
  /** Which side the new window takes: right or below (`'after'`, the default), left or above. */
  readonly placement?: SplitPlacement;
  /** Whether the split keeps `direction` (`'held'`, the default) or follows the shape of its room (`'follow'`). */
  readonly kind?: SplitKind;
  readonly typeId: string;
  readonly state?: S;
  readonly title?: string | null;
}

/**
 * Splits `windowId` and opens a new tab of `typeId` alone in the new half, focused: the "open
 * beside" gesture a pair of linked tabs is built from. The single-instance rule holds here too:
 * reopening such a type focuses the existing tab and splits nothing.
 */
export function splitWindowWithTab<S, G>(
  session: Session<S, G>,
  args: SplitWindowWithTabArgs<S>,
  types: TabTypeLookup,
): Session<S, G> {
  const rule = types(args.typeId);
  if (!rule) return session;

  if (rule.multiInstance !== true) {
    const existing = session.tabs.find((tab) => tab.typeId === args.typeId);
    if (existing) {
      const focused = focusExisting(session, existing.id);
      return args.state !== undefined ? setTabState(focused, { tabId: existing.id, state: args.state }) : focused;
    }
  }

  if (!findWindow(session.tree, args.windowId)) return session;

  const tab = newTabRecord(session, rule, args);
  return {
    ...session,
    tree: splitTreeWindow(session.tree, args.windowId, args.direction, [tab.id], args.placement ?? 'after', args.kind),
    tabs: [...session.tabs, tab],
    focusedTabId: tab.id,
  };
}

/**
 * Splits `windowId` with a fresh EMPTY window beside it: the window chrome's split control. The
 * empty half renders the launcher inline, inviting its first tab. A no-op (same reference) for an
 * unknown window.
 */
export function splitWindowEmpty<S, G>(
  session: Session<S, G>,
  args: { readonly windowId: string; readonly direction: SplitDirection; readonly kind?: SplitKind },
): Session<S, G> {
  const tree = splitTreeWindow(session.tree, args.windowId, args.direction, [], 'after', args.kind);
  if (tree === session.tree) return session;
  return { ...session, tree };
}

/**
 * Stands every split that follows the shape of its room as that shape has it now (`followShape`),
 * on a desk whose plane is `plane` pixels. The desk does this whenever its plane or its tree
 * changes. The same reference where nothing turns.
 */
export function turnSplits<S, G>(
  session: Session<S, G>,
  args: { readonly plane: { readonly width: number; readonly height: number }; readonly stacked?: boolean },
): Session<S, G> {
  const tree = followShape(session.tree, args.plane, args.stacked);
  return tree === session.tree ? session : { ...session, tree };
}

/**
 * Swaps which tab lists occupy two windows: the drag-a-window-between-slots gesture. The grid
 * shape is untouched and focus follows its tab. A no-op (same reference) when either window is
 * missing or they are the same window.
 */
export function swapWindows<S, G>(
  session: Session<S, G>,
  args: { readonly sourceWindowId: string; readonly targetWindowId: string },
): Session<S, G> {
  const tree = swapTreeWindows(session.tree, args.sourceWindowId, args.targetWindowId);
  if (tree === session.tree) return session;
  return { ...session, tree };
}

/**
 * Closes a window: its tabs' records go with it (membership stripped, emptied groups pruned), its
 * sibling takes the space, and closing the last window leaves one fresh empty window, so the desk
 * is never blank. Focus falls to the first tab the sibling shows, else the first window still
 * showing a tab. A no-op (same reference) for an unknown window.
 */
export function closeWindow<S, G>(session: Session<S, G>, args: { readonly windowId: string }): Session<S, G> {
  const window = findWindow(session.tree, args.windowId);
  if (!window) return session;

  const removed = new Set(window.tabIds);
  const sibling = siblingOf(session.tree, args.windowId);
  const tree = closeTreeWindow(session.tree, args.windowId) ?? createInitialWindowTree();

  let focusedTabId = session.focusedTabId;
  if (focusedTabId !== null && removed.has(focusedTabId)) {
    focusedTabId = firstActiveTabIn(sibling) ?? firstActiveTabIn(tree);
  }

  return {
    ...session,
    tree,
    tabs: session.tabs.filter((record) => !removed.has(record.id)),
    linkGroups: groupsWithout(session.linkGroups, removed),
    focusedTabId,
  };
}

/** Drag-resizes a split's divider; the tree clamps the ratio to [0.1, 0.9]. */
export function resizeWindow<S, G>(
  session: Session<S, G>,
  args: { readonly splitId: string; readonly ratio: number },
): Session<S, G> {
  const tree = resizeSplit(session.tree, args.splitId, args.ratio);
  if (tree === session.tree) return session;
  return { ...session, tree };
}

/**
 * Replaces a tab's state. A surface dispatches this so what its tab shows survives a reload. An
 * unknown tab is a no-op, and so is an equal value (compared structurally: the payload is plain
 * data, and the guard is what keeps a write made on every render from churning the session).
 * The state's SHAPE is the surface's contract, not validated here.
 */
export function setTabState<S, G>(
  session: Session<S, G>,
  args: { readonly tabId: string; readonly state: S },
): Session<S, G> {
  const tab = findTab(session, args.tabId);
  if (!tab || sameValue(tab.state, args.state)) return session;
  return {
    ...session,
    tabs: session.tabs.map((record) => (record.id === args.tabId ? { ...record, state: args.state } : record)),
  };
}

/** `setTabState` from the state the tab holds now. */
export function updateTabState<S, G>(
  session: Session<S, G>,
  args: { readonly tabId: string; readonly update: (state: S) => S },
): Session<S, G> {
  const tab = findTab(session, args.tabId);
  if (!tab) return session;
  return setTabState(session, { tabId: args.tabId, state: args.update(tab.state) });
}

/**
 * Every tab's state passed through `fn`, for a change that reaches across the desk (a server that
 * moved, a document renamed). A tab whose state comes back equal keeps its record, and a session
 * nothing changed in is returned as it is (same reference).
 */
export function mapTabStates<S, G>(session: Session<S, G>, fn: (state: S, tab: TabRecord<S>) => S): Session<S, G> {
  let changed = false;
  const tabs = session.tabs.map((tab) => {
    const state = fn(tab.state, tab);
    if (sameValue(state, tab.state)) return tab;
    changed = true;
    return { ...tab, state };
  });
  return changed ? { ...session, tabs } : session;
}

/**
 * Sets the title a person gives a tab; `null` restores the tab type's own title. Unknown tabs and
 * unchanged titles are a no-op (same reference).
 */
export function renameTab<S, G>(
  session: Session<S, G>,
  args: { readonly tabId: string; readonly title: string | null },
): Session<S, G> {
  const tab = findTab(session, args.tabId);
  if (!tab || tab.title === args.title) return session;
  return {
    ...session,
    tabs: session.tabs.map((record) => (record.id === args.tabId ? { ...record, title: args.title } : record)),
  };
}

/**
 * Repairs a session whose tab records share an id. Such a session renders the FIRST record
 * wherever the id appears, so the later record is unreachable and a single-instance type that
 * focuses "the existing tab" of that id shows another surface. Every later duplicate is
 * re-minted; in the tree the first occurrence of the old id in document order stays the first
 * record's, each later occurrence takes a re-minted id in turn, and a record left without a
 * slot is appended to the last window that held the id, so no tab is lost. Link-group members
 * and the focus keep naming the first record. A session with unique ids is returned as is.
 */
export function repairDuplicateTabIds<S, G>(session: Session<S, G>): Session<S, G> {
  const seen = new Set<string>();
  const duplicates: { readonly index: number; readonly oldId: string }[] = [];
  session.tabs.forEach((tab, index) => {
    if (seen.has(tab.id)) duplicates.push({ index, oldId: tab.id });
    else seen.add(tab.id);
  });
  if (duplicates.length === 0) return session;

  const tabs = [...session.tabs];
  let tree = session.tree;
  for (const { index, oldId } of duplicates) {
    const newId = generateTabId({ ...session, tabs, tree });
    tabs[index] = { ...tabs[index]!, id: newId };
    let occurrence = 0;
    let placed = false;
    let lastHolder: string | null = null;
    tree = mapWindows(tree, (leaf) => {
      if (!leaf.tabIds.includes(oldId)) return leaf;
      lastHolder = leaf.id;
      let changed = false;
      const tabIds = leaf.tabIds.map((id) => {
        if (id !== oldId) return id;
        occurrence += 1;
        if (occurrence >= 2 && !placed) {
          placed = true;
          changed = true;
          return newId;
        }
        return id;
      });
      if (!changed) return leaf;
      const activeTabId = leaf.activeTabId === oldId && !tabIds.includes(oldId) ? newId : leaf.activeTabId;
      return { ...leaf, tabIds, activeTabId };
    });
    if (!placed) {
      const holder = lastHolder ?? listWindows(tree)[0]?.id;
      if (holder !== undefined) tree = addTabToWindow(tree, holder, newId);
    }
  }
  return { ...session, tabs, tree };
}

/**
 * The link groups put right: every id its own (a later group under an id already taken is given
 * the next free `lg-N`), every member an open tab, each tab in one group only (the first that
 * lists it) and listed once, and no group left without a member. Groups already sound are
 * returned as they are (same reference).
 */
function repairLinkGroups<G>(groups: readonly LinkGroup<G>[], open: ReadonlySet<string>): readonly LinkGroup<G>[] {
  const taken = new Set(groups.map((group) => group.id));
  let counter = groups.reduce((highest, group) => {
    const match = /^lg-(\d+)$/.exec(group.id);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0);
  const ids = new Set<string>();
  const placed = new Set<string>();
  const repaired: LinkGroup<G>[] = [];
  let changed = false;
  for (const group of groups) {
    let id = group.id;
    if (ids.has(id)) {
      do {
        counter += 1;
        id = `lg-${counter}`;
      } while (taken.has(id));
      taken.add(id);
    }
    ids.add(id);
    const members = group.members.filter((member) => {
      if (!open.has(member) || placed.has(member)) return false;
      placed.add(member);
      return true;
    });
    if (members.length === 0) {
      changed = true;
      continue;
    }
    if (id === group.id && members.length === group.members.length) {
      repaired.push(group);
    } else {
      changed = true;
      repaired.push({ ...group, id, members });
    }
  }
  return changed ? repaired : groups;
}

/**
 * Brings a session back to what the operations above keep true of it, for one that came from
 * storage or from another program: tab ids are unique (`repairDuplicateTabIds`), and so are the
 * ids of windows and splits (`repairNodeIds`) and of link groups; every id on a strip has a
 * record, and a window's active tab is one of its strip (an emptied strip shows none, a strip
 * showing none shows its first); a record no window holds joins the first window, so no tab is
 * lost; a link group names only open tabs, each tab is in one group and listed once, and a group
 * left without a member is pruned; and a focus that names no open tab falls to the first tab
 * shown. A split an earlier build made for an item beside its list is marked as one that follows the
 * shape of its room (`adoptEarlierSplits`). A session already sound is returned as it is (same reference).
 */
export function repairSession<S, G>(session: Session<S, G>): Session<S, G> {
  const unique = repairDuplicateTabIds(session);
  const known = new Set(unique.tabs.map((tab) => tab.id));
  const identified = repairNodeIds(unique.tree);

  const held = new Set<string>();
  let tree = mapWindows(identified, (leaf) => {
    const tabIds = leaf.tabIds.filter((id) => {
      if (!known.has(id) || held.has(id)) return false;
      held.add(id);
      return true;
    });
    const stripChanged = tabIds.length !== leaf.tabIds.length;
    const activeTabId = leaf.activeTabId !== null && tabIds.includes(leaf.activeTabId)
      ? leaf.activeTabId
      : tabIds[0] ?? null;
    if (!stripChanged && activeTabId === leaf.activeTabId) return leaf;
    return { ...leaf, tabIds, activeTabId };
  });
  // `mapWindows` rebuilds every split on its way: keep the tree's own reference when no leaf moved.
  if (sameValue(tree, unique.tree)) tree = unique.tree;

  const firstWindowId = listWindows(tree)[0]?.id;
  for (const tab of unique.tabs) {
    if (held.has(tab.id) || firstWindowId === undefined) continue;
    const active = findWindow(tree, firstWindowId)?.activeTabId ?? null;
    tree = addTabToWindow(tree, firstWindowId, tab.id);
    // The window keeps showing what it showed: a tab found again is added, not put in front.
    if (active !== null) tree = setActiveTab(tree, firstWindowId, active);
    held.add(tab.id);
  }

  const linkGroups = repairLinkGroups(unique.linkGroups, known);
  tree = adoptEarlierSplits(tree, linkGroups.filter((group) => /^beside-\d+$/.test(group.id)).map((group) => group.members));

  // No focus at all is a state the operations themselves leave (an empty desk); a focus naming a
  // tab that is not open is not.
  const focusedTabId = unique.focusedTabId === null || known.has(unique.focusedTabId)
    ? unique.focusedTabId
    : firstActiveTabIn(tree);

  if (tree === unique.tree && linkGroups === unique.linkGroups && focusedTabId === unique.focusedTabId) return unique;
  return { ...unique, tree, linkGroups, focusedTabId };
}
