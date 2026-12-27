/**
 * The window tree: a binary split tree whose every leaf is a rectangular window holding an
 * ordered tab list and one active tab.
 *
 * It is a tiling, not a floating-window manager. `splitWindow` turns a window into two side by
 * side (or stacked); `closeWindow` collapses a window back into its sibling; `swapWindows` ("drag
 * a window between slots") trades which tab list occupies which slot without restructuring the
 * tree. The tab operations below move tabs within and between windows; at this level a window
 * whose last tab leaves stays in the tree with an empty strip. An empty window is a legitimate
 * state, never an error. Whether such a window stays on the desk is the session's decision
 * (`session.ts` collapses an emptied window that has a sibling).
 *
 * Plain TypeScript with no dependency (no React, no DOM), so the tree operations are tested
 * directly under `node --test`. Every operation is immutable and keeps the
 * same-reference-on-no-op idiom: an operation that changes nothing returns its input unchanged.
 */

/**
 * How a split divides its room: `row` puts its two panes side by side, `column` one above the
 * other.
 */
export type SplitDirection = 'row' | 'column';

/** Which side of the split the NEW window takes: `after` is right/below, `before` left/above. */
export type SplitPlacement = 'after' | 'before';

/**
 * Whose a split's direction is: the shape of the room it divides (`follow`: side by side in room
 * wider than tall, one above the other in room taller than wide, `followShape`), or the one it was
 * made with (`held`), which nothing but another split changes.
 */
export type SplitKind = 'follow' | 'held';

/** A window: a strip of tab ids and the one in front. */
export interface WindowLeaf {
  readonly type: 'leaf';
  readonly id: string;
  /** The window's tab strip, in order. */
  readonly tabIds: readonly string[];
  /** The tab this window shows, or `null` for an empty window. Always a member of `tabIds` when set. */
  readonly activeTabId: string | null;
}

/**
 * Two subtrees side by side (`row`) or one above the other (`column`), and the share of the room
 * the first takes.
 */
export interface WindowSplit {
  readonly type: 'split';
  readonly id: string;
  readonly direction: SplitDirection;
  /** Fraction of space given to `first`, clamped to [0.1, 0.9]. */
  readonly ratio: number;
  readonly first: WindowNode;
  readonly second: WindowNode;
}

/** A node of the window tree: a window, or a split of two nodes. */
export type WindowNode = WindowLeaf | WindowSplit;

const MIN_RATIO = 0.1;
const MAX_RATIO = 0.9;

let nextNodeId = 1;

/** Exposed only so tests can reset the counter between cases; not part of the public API surface callers rely on. */
export function resetWindowIdCounterForTests(): void {
  nextNodeId = 1;
}

/** Every node id in the tree, leaves and splits alike. */
function collectNodeIds(node: WindowNode, into: Set<string>): Set<string> {
  into.add(node.id);
  if (node.type === 'split') {
    collectNodeIds(node.first, into);
    collectNodeIds(node.second, into);
  }
  return into;
}

/**
 * Mints the next `${prefix}-N` id that is not already in `taken`. The counter is module state and
 * restarts at 1 on every page load, while a persisted session carries ids minted in earlier
 * sessions — so a fresh id is always checked against the tree it will join, never trusted from
 * the counter alone. A collision made two windows answer to one id: every lookup found the
 * first, and the desk showed the wrong window's tabs.
 */
function generateNodeId(prefix: string, taken: ReadonlySet<string>): string {
  let id = `${prefix}-${nextNodeId}`;
  nextNodeId += 1;
  while (taken.has(id)) {
    id = `${prefix}-${nextNodeId}`;
    nextNodeId += 1;
  }
  return id;
}

/**
 * The tree with every node's id its own: the first node in document order to carry an id keeps
 * it, and a later one (a window or a split) is given a fresh one, minted clear of the whole
 * tree. Two nodes under one id make every lookup find the first, so an operation on "that
 * window" reaches the wrong one, or both. A tree whose ids all differ is returned as it is
 * (same reference). For a tree that came from storage: the operations here never make such ids.
 */
export function repairNodeIds(root: WindowNode): WindowNode {
  const taken = collectNodeIds(root, new Set());
  const seen = new Set<string>();
  function visit(node: WindowNode): WindowNode {
    let id = node.id;
    if (seen.has(id)) {
      id = generateNodeId(node.type === 'leaf' ? 'window' : /^(follow|held)-\d+$/.exec(node.id)?.[1] ?? 'split', taken);
      taken.add(id);
    }
    seen.add(id);
    if (node.type === 'leaf') return id === node.id ? node : { ...node, id };
    const first = visit(node.first);
    const second = visit(node.second);
    return id === node.id && first === node.first && second === node.second ? node : { ...node, id, first, second };
  }
  return visit(root);
}

function makeLeaf(tabIds: readonly string[], taken: ReadonlySet<string>): WindowLeaf {
  return { type: 'leaf', id: generateNodeId('window', taken), tabIds, activeTabId: tabIds[0] ?? null };
}

/** A tree of one window holding `tabIds`, the first of them in front. */
export function createInitialWindowTree(tabIds: readonly string[] = []): WindowNode {
  return makeLeaf(tabIds, new Set());
}

/** Every window of the tree, in document order (first subtree before second). */
export function listWindows(node: WindowNode): readonly WindowLeaf[] {
  if (node.type === 'leaf') return [node];
  return [...listWindows(node.first), ...listWindows(node.second)];
}

/** The window of that id, or `null`. */
export function findWindow(node: WindowNode, windowId: string): WindowLeaf | null {
  if (node.type === 'leaf') return node.id === windowId ? node : null;
  return findWindow(node.first, windowId) ?? findWindow(node.second, windowId);
}

/** The window whose strip holds `tabId`, or `null` when no window does. */
export function windowHoldingTab(node: WindowNode, tabId: string): WindowLeaf | null {
  if (node.type === 'leaf') return node.tabIds.includes(tabId) ? node : null;
  return windowHoldingTab(node.first, tabId) ?? windowHoldingTab(node.second, tabId);
}

/** A split around a window, and the side of it the window lies in. */
export interface SplitAround {
  readonly split: WindowSplit;
  readonly side: 'first' | 'second';
}

/** The splits from the root down to window `windowId`, each with the side the path takes; `null` for an unknown window. */
function pathTo(node: WindowNode, windowId: string): SplitAround[] | null {
  if (node.type === 'leaf') return node.id === windowId ? [] : null;
  const first = pathTo(node.first, windowId);
  if (first !== null) return [{ split: node, side: 'first' }, ...first];
  const second = pathTo(node.second, windowId);
  return second === null ? null : [{ split: node, side: 'second' }, ...second];
}

/**
 * The split that directly holds window `windowId`, and the side of it the window is: what "make
 * both sides equal" acts on. `null` when the window is the whole tree or is not found.
 */
export function parentSplit(root: WindowNode, windowId: string): SplitAround | null {
  return pathTo(root, windowId)?.at(-1) ?? null;
}

/**
 * The nearest split around window `windowId` that divides its room `direction`-wise (side by side
 * for `row`, one above the other for `column`), and the side of it the window lies in: the
 * divider that widens or narrows the window, or makes it taller or shorter. `null` when no split
 * around it runs that way.
 */
export function enclosingSplit(root: WindowNode, windowId: string, direction: SplitDirection): SplitAround | null {
  return pathTo(root, windowId)?.findLast((around) => around.split.direction === direction) ?? null;
}

/**
 * Splits window `targetWindowId` in two: its existing tabs stay where they are and a new window
 * holding `newTabIds` opens beside them — `second` (right or below) by default, `first` (left or
 * above) with `placement: 'before'`. Returns `root` unchanged (same reference) if
 * `targetWindowId` isn't found. The new ids are minted clear of every id already in the tree.
 *
 * `kind` says whether the split keeps `direction` (`held`, the default) or follows the shape of its
 * room from there on (`follow`). It is marked in the split's id alone (`follow-N`, `held-N`), so the
 * stored tree gains no field and an earlier build reads it as it is. An id `split-N` is one of a
 * build before the mark: its direction is held too, but for what `repairSession` finds.
 */
export function splitWindow(
  root: WindowNode,
  targetWindowId: string,
  direction: SplitDirection,
  newTabIds: readonly string[] = [],
  placement: SplitPlacement = 'after',
  kind: SplitKind = 'held',
): WindowNode {
  if (!findWindow(root, targetWindowId)) return root;
  const taken = collectNodeIds(root, new Set());
  const splitId = generateNodeId(kind, taken);
  taken.add(splitId);
  const fresh = makeLeaf(newTabIds, taken);
  return updateWindow(root, targetWindowId, (leaf) => ({
    type: 'split',
    id: splitId,
    direction,
    ratio: 0.5,
    first: placement === 'before' ? fresh : leaf,
    second: placement === 'before' ? leaf : fresh,
  }));
}

/**
 * The subtree on the other side of the split that directly holds window `windowId` — what takes
 * over the window's space when it closes — or `null` when the window is the whole tree or is not
 * found.
 */
export function siblingOf(root: WindowNode, windowId: string): WindowNode | null {
  if (root.type === 'leaf') return null;
  if (root.first.id === windowId) return root.second;
  if (root.second.id === windowId) return root.first;
  return siblingOf(root.first, windowId) ?? siblingOf(root.second, windowId);
}

/**
 * Removes window `targetWindowId`; its sibling takes over the space its parent split occupied. If
 * `targetWindowId` is the whole tree (the last window), returns `null` — the shell is empty.
 * Returns `root` unchanged if `targetWindowId` isn't found. Any tabs the window held leave the
 * tree with it; the caller owns deciding what happens to their records.
 */
export function closeWindow(root: WindowNode, targetWindowId: string): WindowNode | null {
  if (root.type === 'leaf') {
    return root.id === targetWindowId ? null : root;
  }
  const first = closeWindow(root.first, targetWindowId);
  const second = closeWindow(root.second, targetWindowId);
  if (first === null) return second;
  if (second === null) return first;
  if (first === root.first && second === root.second) return root;
  return { ...root, first, second };
}

/**
 * "Drag a window between slots": swaps which tab list (and active tab) occupies
 * `sourceWindowId` and `targetWindowId`. The grid shape is untouched — only the two windows'
 * contents trade places. A no-op (same reference back) if either id is missing or they're the
 * same window.
 */
export function swapWindows(root: WindowNode, sourceWindowId: string, targetWindowId: string): WindowNode {
  if (sourceWindowId === targetWindowId) return root;
  const source = findWindow(root, sourceWindowId);
  const target = findWindow(root, targetWindowId);
  if (!source || !target) return root;
  return mapWindows(root, (leaf) => {
    if (leaf.id === sourceWindowId) return { ...leaf, tabIds: target.tabIds, activeTabId: target.activeTabId };
    if (leaf.id === targetWindowId) return { ...leaf, tabIds: source.tabIds, activeTabId: source.activeTabId };
    return leaf;
  });
}

/** Maps every leaf in document order (first subtree before second), keeping the shape. */
export function mapWindows(node: WindowNode, fn: (leaf: WindowLeaf) => WindowLeaf): WindowNode {
  if (node.type === 'leaf') return fn(node);
  return { ...node, first: mapWindows(node.first, fn), second: mapWindows(node.second, fn) };
}

/** Replace one window in the tree, keeping the same-reference idiom when `fn` returns its input. */
function updateWindow(node: WindowNode, windowId: string, fn: (leaf: WindowLeaf) => WindowNode): WindowNode {
  if (node.type === 'leaf') return node.id === windowId ? fn(node) : node;
  const first = updateWindow(node.first, windowId, fn);
  const second = updateWindow(node.second, windowId, fn);
  if (first === node.first && second === node.second) return node;
  return { ...node, first, second };
}

/**
 * Drag-resizes the divider owned by split `splitId`; `ratio` is clamped to [0.1, 0.9]. A ratio that
 * is not a number (a divider dragged on a plane that has no size yet divides by zero) moves
 * nothing: stored, it would lay every window of the split out nowhere, and would not survive
 * being written as JSON. A no-op (same reference) for an unknown split, and for the ratio the
 * split already has.
 */
export function resizeSplit(root: WindowNode, splitId: string, ratio: number): WindowNode {
  if (Number.isNaN(ratio)) return root;
  const clamped = Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio));
  if (root.type === 'leaf') return root;
  // A divider held against its limit asks for the same ratio on every move of the pointer.
  if (root.id === splitId) return root.ratio === clamped ? root : { ...root, ratio: clamped };
  const first = resizeSplit(root.first, splitId, ratio);
  const second = resizeSplit(root.second, splitId, ratio);
  if (first === root.first && second === root.second) return root;
  return { ...root, first, second };
}

/* ── Splits that follow the shape of their room ──────────────────────────────────────────────── */

/** Whether the split follows the shape of its room (`SplitKind`); told by its id. */
export function followsShape(split: Pick<WindowSplit, 'id'>): boolean {
  return /^follow-\d+$/.test(split.id);
}

/**
 * How much longer the other side of its room must be before a split that follows turns: a tenth.
 * Nearly square room would otherwise turn a desk at every few pixels (a browser's bar that comes
 * and goes, a divider dragged past the middle).
 */
export const TURN_MARGIN = 1.1;

/**
 * The tree with every split that follows the shape of its room (`followsShape`) standing as that
 * shape has it now, on a plane of `plane` pixels: side by side in room wider than tall, one above
 * the other in room taller than wide, and as it stands while neither side is longer by
 * `TURN_MARGIN`. Every other split keeps its direction, and every split its id and its ratio. With
 * `stacked` (a desk that draws every division down) those that follow stand down too, so that the
 * desk, widened, turns them by its shape alone. The same reference where nothing turns, and for a
 * plane without a size.
 */
export function followShape(root: WindowNode, plane: { readonly width: number; readonly height: number }, stacked = false): WindowNode {
  if (!(plane.width > 0) || !(plane.height > 0)) return root;
  function visit(node: WindowNode, width: number, height: number): WindowNode {
    if (node.type === 'leaf') return node;
    let { direction } = node;
    if (followsShape(node)) {
      if (stacked || height > width * TURN_MARGIN) direction = 'column';
      else if (width > height * TURN_MARGIN) direction = 'row';
    }
    const across = direction === 'row' && !stacked;
    const ratio = Math.min(MAX_RATIO, Math.max(MIN_RATIO, node.ratio));
    const first = across ? visit(node.first, width * ratio, height) : visit(node.first, width, height * ratio);
    const second = across ? visit(node.second, width * (1 - ratio), height) : visit(node.second, width, height * (1 - ratio));
    if (direction === node.direction && first === node.first && second === node.second) return node;
    return { ...node, direction, first, second };
  }
  return visit(root, plane.width, plane.height);
}

/**
 * The tree with the splits that a build before the mark made for an item beside its list marked as
 * ones that follow the shape of their room: each `split-N` across that parts two tabs of one group
 * of `groups` (the links made for such items). One down is left as it is: a person may have made it,
 * and that build never made one for a stacked desk, where every division was kept as one across.
 * This build makes no `split-N`, so one found is always an earlier build's. The same reference for a
 * tree that has none.
 */
export function adoptEarlierSplits(root: WindowNode, groups: readonly (readonly string[])[]): WindowNode {
  const taken = collectNodeIds(root, new Set());
  const holds = (node: WindowNode, tabIds: readonly string[]) => tabIds.some((id) => windowHoldingTab(node, id) !== null);
  function visit(node: WindowNode): WindowNode {
    if (node.type === 'leaf') return node;
    const first = visit(node.first);
    const second = visit(node.second);
    let { id } = node;
    if (node.direction === 'row' && /^split-\d+$/.test(id) && groups.some((tabIds) => holds(node.first, tabIds) && holds(node.second, tabIds))) {
      id = generateNodeId('follow', taken);
      taken.add(id);
    }
    return id === node.id && first === node.first && second === node.second ? node : { ...node, id, first, second };
  }
  return visit(root);
}

/* ── Layout ──────────────────────────────────────────────────────────────────────────────────── */

/** A rectangle on the desk plane, every edge a fraction of the plane (0..1). */
export interface LayoutRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** A window and its rectangle on the desk's plane. */
export interface WindowSlot {
  readonly id: string;
  readonly window: WindowLeaf;
  readonly rect: LayoutRect;
}

/**
 * A split and the rectangle it divides; its divider lies on the boundary between the two panes.
 */
export interface SplitSlot {
  readonly id: string;
  readonly direction: SplitDirection;
  /** The ratio as laid out, clamped to [0.1, 0.9] exactly as `resizeSplit` clamps it. */
  readonly ratio: number;
  /** The whole area the split divides; its divider lies on the boundary between the two panes. */
  readonly rect: LayoutRect;
}

/** The tree laid out flat: one rectangle per window and per split. */
export interface WindowLayout {
  /** Every window once, in document order (first subtree before second). */
  readonly windows: readonly WindowSlot[];
  /** Every split once, parents before their children. */
  readonly splits: readonly SplitSlot[];
}

const WHOLE_PLANE: LayoutRect = { left: 0, top: 0, width: 1, height: 1 };

/**
 * Flattens the tree into one rectangle per window and per split, as fractions of the plane: the
 * first pane of a split takes `ratio` of the split along its direction, the second the rest.
 * The renderer positions every window from this flat list, so a window keeps its place in the
 * list (and everything mounted inside it) when the tree around it is restructured — a split
 * opening beside it, a sibling closing, a tab moving in or out. The gap between windows and the
 * divider's thickness are the stylesheet's business, not the model's: the divider sits on the
 * boundary line this layout computes.
 */
export function layoutWindowTree(node: WindowNode): WindowLayout {
  const windows: WindowSlot[] = [];
  const splits: SplitSlot[] = [];
  function visit(current: WindowNode, rect: LayoutRect): void {
    if (current.type === 'leaf') {
      windows.push({ id: current.id, window: current, rect });
      return;
    }
    const ratio = Math.min(MAX_RATIO, Math.max(MIN_RATIO, current.ratio));
    splits.push({ id: current.id, direction: current.direction, ratio, rect });
    if (current.direction === 'row') {
      const firstWidth = rect.width * ratio;
      visit(current.first, { ...rect, width: firstWidth });
      visit(current.second, { ...rect, left: rect.left + firstWidth, width: rect.width - firstWidth });
    } else {
      const firstHeight = rect.height * ratio;
      visit(current.first, { ...rect, height: firstHeight });
      visit(current.second, { ...rect, top: rect.top + firstHeight, height: rect.height - firstHeight });
    }
  }
  visit(node, WHOLE_PLANE);
  return { windows, splits };
}

/**
 * `byWindow` without the entries of windows `layout` no longer holds, or `byWindow` itself when
 * every entry's window is still laid out, so a state setter handed the answer renders nothing new.
 * Per-window presentation state (the measured header heights) is pruned with it when a window
 * closes; otherwise each closed window's entry stays for the life of the page.
 */
export function retainLaidOutWindows<T>(byWindow: ReadonlyMap<string, T>, layout: WindowLayout): ReadonlyMap<string, T> {
  const laidOut = new Set(layout.windows.map((slot) => slot.id));
  let retained: Map<string, T> | null = null;
  for (const windowId of byWindow.keys()) {
    if (laidOut.has(windowId)) continue;
    retained ??= new Map(byWindow);
    retained.delete(windowId);
  }
  return retained ?? byWindow;
}

/* ── Tab operations ──────────────────────────────────────────────────────────────────────────── */

function insertAt(tabIds: readonly string[], tabId: string, index: number | undefined): readonly string[] {
  const at = index === undefined ? tabIds.length : Math.min(Math.max(0, index), tabIds.length);
  return [...tabIds.slice(0, at), tabId, ...tabIds.slice(at)];
}

/**
 * The active tab after `tabId` leaves a window: the tab that slid into its strip position, else
 * the previous one, else `null` (the window emptied). Unchanged when the removed tab wasn't the
 * active one.
 */
function activeAfterRemoval(leaf: WindowLeaf, tabId: string, remaining: readonly string[]): string | null {
  if (leaf.activeTabId !== tabId) return leaf.activeTabId;
  const index = leaf.tabIds.indexOf(tabId);
  return remaining[index] ?? remaining[index - 1] ?? null;
}

/**
 * Adds `tabId` to window `windowId` at `index` (the strip's end by default) and makes it the
 * window's active tab. A no-op (same reference) if the window is missing or already holds the tab.
 */
export function addTabToWindow(root: WindowNode, windowId: string, tabId: string, index?: number): WindowNode {
  return updateWindow(root, windowId, (leaf) => {
    if (leaf.tabIds.includes(tabId)) return leaf;
    return { ...leaf, tabIds: insertAt(leaf.tabIds, tabId, index), activeTabId: tabId };
  });
}

/**
 * Removes `tabId` from window `windowId`. If it was the active tab, its strip neighbour takes
 * over (next first, then previous); the window stays in the tree even when emptied. A no-op
 * (same reference) if the window is missing or does not hold the tab.
 */
export function removeTabFromWindow(root: WindowNode, windowId: string, tabId: string): WindowNode {
  return updateWindow(root, windowId, (leaf) => {
    if (!leaf.tabIds.includes(tabId)) return leaf;
    const remaining = leaf.tabIds.filter((id) => id !== tabId);
    return { ...leaf, tabIds: remaining, activeTabId: activeAfterRemoval(leaf, tabId, remaining) };
  });
}

/**
 * Moves `tabId` from window `fromWindowId` into window `toWindowId` at `index` (the target
 * strip's end by default), where it becomes the active tab; the source window's active tab falls
 * back to a strip neighbour as in `removeTabFromWindow`. A no-op (same reference) if either
 * window is missing, the source does not hold the tab, or source and target are the same window
 * — reordering within one window is `reorderTabInWindow`'s job.
 */
export function moveTabBetweenWindows(
  root: WindowNode,
  tabId: string,
  fromWindowId: string,
  toWindowId: string,
  index?: number,
): WindowNode {
  if (fromWindowId === toWindowId) return root;
  const source = findWindow(root, fromWindowId);
  const target = findWindow(root, toWindowId);
  if (!source || !target || !source.tabIds.includes(tabId)) return root;
  const removed = removeTabFromWindow(root, fromWindowId, tabId);
  return addTabToWindow(removed, toWindowId, tabId, index);
}

/**
 * Moves `tabId` to position `toIndex` within window `windowId`'s strip (clamped to the strip).
 * A no-op (same reference) if the window is missing, does not hold the tab, or the order does
 * not change.
 */
export function reorderTabInWindow(root: WindowNode, windowId: string, tabId: string, toIndex: number): WindowNode {
  return updateWindow(root, windowId, (leaf) => {
    const from = leaf.tabIds.indexOf(tabId);
    if (from === -1) return leaf;
    const to = Math.min(Math.max(0, toIndex), leaf.tabIds.length - 1);
    if (from === to) return leaf;
    const without = leaf.tabIds.filter((id) => id !== tabId);
    return { ...leaf, tabIds: insertAt(without, tabId, to) };
  });
}

/**
 * Makes `tabId` the active tab of window `windowId`. A no-op (same reference) if the window is
 * missing, the tab is not a member of its strip, or it is already active.
 */
export function setActiveTab(root: WindowNode, windowId: string, tabId: string): WindowNode {
  return updateWindow(root, windowId, (leaf) => {
    if (!leaf.tabIds.includes(tabId) || leaf.activeTabId === tabId) return leaf;
    return { ...leaf, activeTabId: tabId };
  });
}
