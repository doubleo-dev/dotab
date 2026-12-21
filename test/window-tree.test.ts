/**
 * The window tree (`src/core/windowTree.ts`): a binary split tree whose leaves are windows, each
 * an ordered tab strip with one active tab. Plain data and pure functions, exercised directly.
 */

import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  createInitialWindowTree,
  listWindows,
  findWindow,
  windowHoldingTab,
  splitWindow,
  closeWindow,
  swapWindows,
  resizeSplit,
  addTabToWindow,
  removeTabFromWindow,
  moveTabBetweenWindows,
  reorderTabInWindow,
  setActiveTab,
  siblingOf,
  mapWindows,
  layoutWindowTree,
  retainLaidOutWindows,
  resetWindowIdCounterForTests,
  parentSplit,
  enclosingSplit,
  type LayoutRect,
  type WindowLeaf,
  type WindowNode,
  type WindowSplit,
} from '../src/core/windowTree.ts';

beforeEach(() => {
  resetWindowIdCounterForTests();
});

function leafOf(node: WindowNode): WindowLeaf {
  assert.equal(node.type, 'leaf');
  return node as WindowLeaf;
}

function splitOf(node: WindowNode): WindowSplit {
  assert.equal(node.type, 'split');
  return node as WindowSplit;
}

/** One window holding tabs a and b, split with a second window holding tab c. */
function twoWindowTree(): { root: WindowNode; first: WindowLeaf; second: WindowLeaf } {
  const initial = createInitialWindowTree(['tab-a', 'tab-b']);
  const root = splitWindow(initial, (initial as WindowLeaf).id, 'row', ['tab-c']);
  const split = splitOf(root);
  return { root, first: leafOf(split.first), second: leafOf(split.second) };
}

describe('createInitialWindowTree / listWindows / findWindow', () => {
  test('a fresh tree is a single window holding the given tabs with the first one active', () => {
    const root = leafOf(createInitialWindowTree(['tab-a', 'tab-b']));
    assert.deepEqual(root.tabIds, ['tab-a', 'tab-b']);
    assert.equal(root.activeTabId, 'tab-a');
    assert.deepEqual(listWindows(root), [root]);
  });

  test('a fresh empty tree is a legitimate empty window, not an error', () => {
    const root = leafOf(createInitialWindowTree());
    assert.deepEqual(root.tabIds, []);
    assert.equal(root.activeTabId, null);
  });

  test('findWindow locates a window by id anywhere in the tree, or returns null', () => {
    const { root, second } = twoWindowTree();
    assert.equal(findWindow(root, second.id), second);
    assert.equal(findWindow(root, 'nonexistent'), null);
  });

  test('windowHoldingTab names the window whose strip holds a tab, or returns null', () => {
    const { root, first, second } = twoWindowTree();
    assert.equal(windowHoldingTab(root, 'tab-b')?.id, first.id);
    assert.equal(windowHoldingTab(root, 'tab-c')?.id, second.id);
    assert.equal(windowHoldingTab(root, 'tab-z'), null);
  });

  test('listWindows lists every window once in document order, the first subtree before the second', () => {
    const { root, first, second } = twoWindowTree();
    const deeper = splitWindow(root, first.id, 'column', ['tab-d']);
    const ids = listWindows(deeper).map((window) => window.id);
    assert.equal(ids.length, 3);
    assert.equal(ids[0], first.id);
    assert.deepEqual(listWindows(deeper)[1]!.tabIds, ['tab-d']);
    assert.equal(ids[2], second.id);
  });
});

describe('splitWindow', () => {
  test('splitting keeps the existing window first and a new window with the given tabs second, at ratio 0.5', () => {
    const { root, first, second } = twoWindowTree();
    const split = splitOf(root);
    assert.equal(split.direction, 'row');
    assert.equal(split.ratio, 0.5);
    assert.deepEqual(first.tabIds, ['tab-a', 'tab-b']);
    assert.deepEqual(second.tabIds, ['tab-c']);
    assert.equal(second.activeTabId, 'tab-c');
  });

  test('splitting a nested window reaches it and leaves the rest structurally intact', () => {
    const { root, second } = twoWindowTree();
    const deeper = splitWindow(root, second.id, 'column', []);
    const inner = splitOf(splitOf(deeper).second);
    assert.equal(inner.direction, 'column');
    assert.deepEqual(leafOf(inner.first).tabIds, ['tab-c']);
    assert.deepEqual(leafOf(inner.second).tabIds, []);
    assert.equal(leafOf(inner.second).activeTabId, null);
    assert.equal(splitOf(deeper).first, splitOf(root).first);
  });

  test('splitting an unknown window is a no-op returning the same reference', () => {
    const { root } = twoWindowTree();
    assert.equal(splitWindow(root, 'nonexistent', 'row', ['tab-z']), root);
  });
});

describe('closeWindow', () => {
  test('closing one window hands its space to the sibling', () => {
    const { root, first, second } = twoWindowTree();
    const closed = closeWindow(root, second.id);
    assert.equal(closed, first);
  });

  test('closing a nested window hands its parent split\'s place to its sibling and leaves the rest as it was', () => {
    const { root, first, second } = twoWindowTree();
    const deeper = splitWindow(root, second.id, 'column', ['tab-d']);
    const inner = splitOf(splitOf(deeper).second);
    const lower = leafOf(inner.second);
    const closed = splitOf(closeWindow(deeper, lower.id)!);
    assert.equal(closed.id, splitOf(root).id);
    assert.equal(closed.first, first);
    assert.equal(closed.second, inner.first);
    assert.equal(leafOf(closed.second).id, second.id);
  });

  test('closing the last window empties the shell (null)', () => {
    const root = createInitialWindowTree(['tab-a']);
    assert.equal(closeWindow(root, (root as WindowLeaf).id), null);
  });

  test('closing an unknown window is a no-op returning the same reference', () => {
    const { root } = twoWindowTree();
    assert.equal(closeWindow(root, 'nonexistent'), root);
  });
});

describe('swapWindows', () => {
  test('two windows trade tab lists and active tabs without changing the grid shape', () => {
    const { root, first, second } = twoWindowTree();
    const swapped = splitOf(swapWindows(root, first.id, second.id));
    assert.equal(swapped.id, splitOf(root).id);
    assert.deepEqual(leafOf(swapped.first).tabIds, ['tab-c']);
    assert.equal(leafOf(swapped.first).activeTabId, 'tab-c');
    assert.deepEqual(leafOf(swapped.second).tabIds, ['tab-a', 'tab-b']);
    assert.equal(leafOf(swapped.second).activeTabId, 'tab-a');
  });

  test('the slots keep their window ids; only the contents trade places', () => {
    const { root, first, second } = twoWindowTree();
    const swapped = splitOf(swapWindows(root, first.id, second.id));
    assert.equal(leafOf(swapped.first).id, first.id);
    assert.equal(leafOf(swapped.second).id, second.id);
  });

  test('swapping a window with itself or with a missing window is a no-op returning the same reference', () => {
    const { root, first } = twoWindowTree();
    assert.equal(swapWindows(root, first.id, first.id), root);
    assert.equal(swapWindows(root, first.id, 'nonexistent'), root);
    assert.equal(swapWindows(root, 'nonexistent', first.id), root);
  });
});

describe('resizeSplit', () => {
  test('resizing sets the ratio and clamps it to [0.1, 0.9]', () => {
    const { root } = twoWindowTree();
    const splitId = splitOf(root).id;
    assert.equal(splitOf(resizeSplit(root, splitId, 0.3)).ratio, 0.3);
    assert.equal(splitOf(resizeSplit(root, splitId, 0.01)).ratio, 0.1);
    assert.equal(splitOf(resizeSplit(root, splitId, 1.5)).ratio, 0.9);
  });

  test('resizing a nested split reaches it and leaves its parent\'s ratio alone', () => {
    const { root, second } = twoWindowTree();
    const deeper = splitWindow(root, second.id, 'column', ['tab-d']);
    const innerId = splitOf(splitOf(deeper).second).id;
    const resized = splitOf(resizeSplit(deeper, innerId, 0.7));
    assert.equal(resized.ratio, 0.5);
    assert.equal(splitOf(resized.second).ratio, 0.7);
    assert.equal(resized.first, splitOf(deeper).first);
  });

  test('a ratio that is not a number moves nothing: the same reference, the stored ratio kept', () => {
    const { root } = twoWindowTree();
    const splitId = splitOf(root).id;
    assert.equal(resizeSplit(root, splitId, Number.NaN), root);
    const resized = resizeSplit(root, splitId, 0.3);
    assert.equal(resizeSplit(resized, splitId, 0 / 0), resized);
    assert.equal(splitOf(resized).ratio, 0.3);
    assert.doesNotMatch(JSON.stringify(resizeSplit(resized, splitId, Number.NaN)), /null/, 'what is stored survives JSON');
  });

  test('an infinite ratio is a number: plus Infinity is clamped to 0.9 and minus Infinity to 0.1', () => {
    const { root } = twoWindowTree();
    const splitId = splitOf(root).id;
    assert.equal(splitOf(resizeSplit(root, splitId, Number.POSITIVE_INFINITY)).ratio, 0.9);
    assert.equal(splitOf(resizeSplit(root, splitId, Number.NEGATIVE_INFINITY)).ratio, 0.1);
    assert.equal(splitOf(resizeSplit(root, splitId, 1 / 0)).ratio, 0.9);
  });

  test('resizing a split to the ratio it already has, or to one that clamps to it, changes nothing: the same reference', () => {
    const { root } = twoWindowTree();
    const splitId = splitOf(root).id;
    assert.equal(resizeSplit(root, splitId, 0.5), root);
    const widest = resizeSplit(root, splitId, 0.9);
    assert.equal(resizeSplit(widest, splitId, 0.95), widest, 'a drag past the limit moves nothing');
  });

  test('resizing a leaf or an unknown split is a no-op returning the same reference', () => {
    const single = createInitialWindowTree(['tab-a']);
    assert.equal(resizeSplit(single, 'anything', 0.4), single);
    const { root } = twoWindowTree();
    assert.equal(resizeSplit(root, 'nonexistent', 0.4), root);
  });
});

describe('addTabToWindow', () => {
  test('a new tab lands at the strip end by default and becomes the active tab', () => {
    const { root, first } = twoWindowTree();
    const added = addTabToWindow(root, first.id, 'tab-d');
    const window = findWindow(added, first.id)!;
    assert.deepEqual(window.tabIds, ['tab-a', 'tab-b', 'tab-d']);
    assert.equal(window.activeTabId, 'tab-d');
  });

  test('an explicit index places the tab within the strip', () => {
    const { root, first } = twoWindowTree();
    const added = addTabToWindow(root, first.id, 'tab-d', 1);
    assert.deepEqual(findWindow(added, first.id)!.tabIds, ['tab-a', 'tab-d', 'tab-b']);
  });

  test('adding to a missing window or re-adding a held tab is a no-op returning the same reference', () => {
    const { root, first } = twoWindowTree();
    assert.equal(addTabToWindow(root, 'nonexistent', 'tab-d'), root);
    assert.equal(addTabToWindow(root, first.id, 'tab-a'), root);
  });
});

describe('removeTabFromWindow', () => {
  test('removing the active tab activates the next strip neighbour, then the previous one', () => {
    const { root, first } = twoWindowTree();
    const next = removeTabFromWindow(root, first.id, 'tab-a');
    assert.deepEqual(findWindow(next, first.id)!.tabIds, ['tab-b']);
    assert.equal(findWindow(next, first.id)!.activeTabId, 'tab-b');

    const focusLast = setActiveTab(root, first.id, 'tab-b');
    const previous = removeTabFromWindow(focusLast, first.id, 'tab-b');
    assert.equal(findWindow(previous, first.id)!.activeTabId, 'tab-a');
  });

  test('in the middle of a strip, the tab that slides into the removed one\'s place takes over, not the previous', () => {
    const { root, first } = twoWindowTree();
    const three = setActiveTab(addTabToWindow(root, first.id, 'tab-d'), first.id, 'tab-b');
    const removed = removeTabFromWindow(three, first.id, 'tab-b');
    assert.deepEqual(findWindow(removed, first.id)!.tabIds, ['tab-a', 'tab-d']);
    assert.equal(findWindow(removed, first.id)!.activeTabId, 'tab-d');
  });

  test('removing a non-active tab leaves the active tab alone', () => {
    const { root, first } = twoWindowTree();
    const removed = removeTabFromWindow(root, first.id, 'tab-b');
    assert.equal(findWindow(removed, first.id)!.activeTabId, 'tab-a');
  });

  test('removing the last tab leaves an empty window in the tree', () => {
    const { root, second } = twoWindowTree();
    const removed = removeTabFromWindow(root, second.id, 'tab-c');
    const window = findWindow(removed, second.id)!;
    assert.deepEqual(window.tabIds, []);
    assert.equal(window.activeTabId, null);
    assert.equal(listWindows(removed).length, 2);
  });

  test('removing from a missing window or a tab the window does not hold is a no-op returning the same reference', () => {
    const { root, first } = twoWindowTree();
    assert.equal(removeTabFromWindow(root, 'nonexistent', 'tab-a'), root);
    assert.equal(removeTabFromWindow(root, first.id, 'tab-c'), root);
  });
});

describe('moveTabBetweenWindows', () => {
  test('a moved tab leaves the source strip, joins the target at the given position and becomes active there', () => {
    const { root, first, second } = twoWindowTree();
    const moved = moveTabBetweenWindows(root, 'tab-a', first.id, second.id, 0);
    assert.deepEqual(findWindow(moved, first.id)!.tabIds, ['tab-b']);
    assert.equal(findWindow(moved, first.id)!.activeTabId, 'tab-b');
    assert.deepEqual(findWindow(moved, second.id)!.tabIds, ['tab-a', 'tab-c']);
    assert.equal(findWindow(moved, second.id)!.activeTabId, 'tab-a');
  });

  test('without an index the tab joins the end of the target strip', () => {
    const { root, first, second } = twoWindowTree();
    const moved = moveTabBetweenWindows(root, 'tab-b', first.id, second.id);
    assert.deepEqual(findWindow(moved, second.id)!.tabIds, ['tab-c', 'tab-b']);
    assert.equal(findWindow(moved, first.id)!.activeTabId, 'tab-a');
  });

  test('moving to the same window, from a window not holding the tab, or across a missing window is a no-op', () => {
    const { root, first, second } = twoWindowTree();
    assert.equal(moveTabBetweenWindows(root, 'tab-a', first.id, first.id), root);
    assert.equal(moveTabBetweenWindows(root, 'tab-c', first.id, second.id), root);
    assert.equal(moveTabBetweenWindows(root, 'tab-a', first.id, 'nonexistent'), root);
    assert.equal(moveTabBetweenWindows(root, 'tab-a', 'nonexistent', second.id), root);
  });
});

describe('reorderTabInWindow', () => {
  test('a tab moves to the requested strip position, clamped to the strip', () => {
    const { root, first } = twoWindowTree();
    const withThree = addTabToWindow(root, first.id, 'tab-d');
    const reordered = reorderTabInWindow(withThree, first.id, 'tab-d', 0);
    assert.deepEqual(findWindow(reordered, first.id)!.tabIds, ['tab-d', 'tab-a', 'tab-b']);
    const clamped = reorderTabInWindow(withThree, first.id, 'tab-a', 99);
    assert.deepEqual(findWindow(clamped, first.id)!.tabIds, ['tab-b', 'tab-d', 'tab-a']);
    const below = reorderTabInWindow(withThree, first.id, 'tab-d', -5);
    assert.deepEqual(findWindow(below, first.id)!.tabIds, ['tab-d', 'tab-a', 'tab-b']);
  });

  test('a reorder leaves the active tab as it was', () => {
    const { root, first } = twoWindowTree();
    const reordered = reorderTabInWindow(root, first.id, 'tab-b', 0);
    assert.equal(findWindow(reordered, first.id)!.activeTabId, 'tab-a');
  });

  test('reordering to the position a tab already holds, or a tab the window does not hold, is a no-op', () => {
    const { root, first } = twoWindowTree();
    assert.equal(reorderTabInWindow(root, first.id, 'tab-a', 0), root);
    assert.equal(reorderTabInWindow(root, first.id, 'tab-c', 0), root);
    assert.equal(reorderTabInWindow(root, first.id, 'tab-b', 99), root, 'clamped to where it already is');
    assert.equal(reorderTabInWindow(root, 'nonexistent', 'tab-a', 1), root);
  });
});

describe('setActiveTab', () => {
  test('a member tab becomes the window active tab', () => {
    const { root, first } = twoWindowTree();
    const focused = setActiveTab(root, first.id, 'tab-b');
    assert.equal(findWindow(focused, first.id)!.activeTabId, 'tab-b');
  });

  test('a non-member tab, a missing window, or the already-active tab is a no-op returning the same reference', () => {
    const { root, first } = twoWindowTree();
    assert.equal(setActiveTab(root, first.id, 'tab-c'), root);
    assert.equal(setActiveTab(root, 'nonexistent', 'tab-a'), root);
    assert.equal(setActiveTab(root, first.id, 'tab-a'), root);
  });

  test('a change in one window keeps every other subtree by reference', () => {
    const { root, first, second } = twoWindowTree();
    const focused = splitOf(setActiveTab(root, first.id, 'tab-b'));
    assert.equal(focused.second, second);
  });
});

describe('mapWindows', () => {
  test('every leaf is visited once in document order and the shape is kept', () => {
    const { root, first, second } = twoWindowTree();
    const visited: string[] = [];
    const mapped = splitOf(mapWindows(root, (leaf) => {
      visited.push(leaf.id);
      return { ...leaf, tabIds: [...leaf.tabIds, `${leaf.id}-extra`] };
    }));
    assert.deepEqual(visited, [first.id, second.id]);
    assert.equal(mapped.id, splitOf(root).id);
    assert.equal(mapped.direction, 'row');
    assert.equal(mapped.ratio, 0.5);
    assert.deepEqual(leafOf(mapped.first).tabIds, ['tab-a', 'tab-b', `${first.id}-extra`]);
    assert.deepEqual(leafOf(mapped.second).tabIds, ['tab-c', `${second.id}-extra`]);
  });
});

describe('splitWindow placement and id minting', () => {
  test("placement 'before' puts the new window first (left or above), the existing one second", () => {
    const initial = createInitialWindowTree(['tab-a']);
    const root = splitOf(splitWindow(initial, initial.id, 'column', ['tab-b'], 'before'));
    assert.equal(root.direction, 'column');
    assert.deepEqual(leafOf(root.first).tabIds, ['tab-b']);
    assert.equal(leafOf(root.second).id, initial.id);
    assert.deepEqual(leafOf(root.second).tabIds, ['tab-a']);
  });

  test('the default placement is after, exactly as before', () => {
    const initial = createInitialWindowTree(['tab-a']);
    const root = splitOf(splitWindow(initial, initial.id, 'row', ['tab-b']));
    assert.equal(leafOf(root.first).id, initial.id);
    assert.deepEqual(leafOf(root.second).tabIds, ['tab-b']);
  });

  test('ids are minted clear of every id already in the tree — the counter restarting after a reload cannot collide', () => {
    // A tree as a persisted session carries it: ids minted by an earlier page load.
    const persisted: WindowNode = {
      type: 'split',
      id: 'split-2',
      direction: 'row',
      ratio: 0.5,
      first: { type: 'leaf', id: 'window-1', tabIds: ['tab-a'], activeTabId: 'tab-a' },
      second: { type: 'leaf', id: 'window-3', tabIds: ['tab-b'], activeTabId: 'tab-b' },
    };
    resetWindowIdCounterForTests();
    const root = splitOf(splitWindow(persisted, 'window-3', 'column', ['tab-c']));
    const ids = listWindows(root).map((window) => window.id);
    assert.equal(new Set(ids).size, ids.length, `window ids must be unique, got ${ids.join(', ')}`);
    const inner = splitOf(root.second);
    assert.notEqual(inner.id, 'split-2');
    assert.notEqual(leafOf(inner.second).id, 'window-1');
    assert.notEqual(leafOf(inner.second).id, 'window-3');
    assert.deepEqual(leafOf(inner.second).tabIds, ['tab-c']);
  });

  test('the ids the restarted counter would mint next are skipped when the tree already holds them', () => {
    const persisted: WindowNode = {
      type: 'split',
      id: 'split-1',
      direction: 'row',
      ratio: 0.5,
      first: { type: 'leaf', id: 'window-1', tabIds: ['tab-a'], activeTabId: 'tab-a' },
      second: { type: 'leaf', id: 'window-2', tabIds: ['tab-b'], activeTabId: 'tab-b' },
    };
    resetWindowIdCounterForTests();
    const root = splitOf(splitWindow(persisted, 'window-2', 'column', ['tab-c']));
    const inner = splitOf(root.second);
    assert.equal(root.id, 'split-1');
    assert.notEqual(inner.id, 'split-1', 'the new split does not answer to the root\'s id');
    const ids = listWindows(root).map((window) => window.id);
    assert.equal(new Set(ids).size, 3, `window ids must be unique, got ${ids.join(', ')}`);
    assert.equal(findWindow(root, 'window-2'), inner.first, 'the old id still finds the window that had it');
  });
});

describe('siblingOf', () => {
  test('the other side of the split holding the window; null for the root and for an unknown id', () => {
    const { root, first, second } = twoWindowTree();
    assert.equal(siblingOf(root, first.id), second);
    assert.equal(siblingOf(root, second.id), first);
    assert.equal(siblingOf(root, 'window-nope'), null);
    const lone = createInitialWindowTree(['tab-a']);
    assert.equal(siblingOf(lone, lone.id), null);
  });

  test('deeper in the tree, the sibling is the subtree beside the window, not a leaf', () => {
    const { root, second } = twoWindowTree();
    const deeper = splitWindow(root, second.id, 'column', ['tab-d']);
    const innerSplit = splitOf(splitOf(deeper).second);
    assert.equal(siblingOf(deeper, leafOf(splitOf(deeper).first).id), innerSplit);
    assert.equal(siblingOf(deeper, leafOf(innerSplit.second).id), innerSplit.first);
  });
});

describe('layoutWindowTree', () => {
  const EPSILON = 1e-9;

  function assertRect(actual: LayoutRect, expected: LayoutRect, label: string): void {
    for (const key of ['left', 'top', 'width', 'height'] as const) {
      assert.ok(
        Math.abs(actual[key] - expected[key]) < EPSILON,
        `${label}: ${key} is ${actual[key]}, expected ${expected[key]}`,
      );
    }
  }

  function findSplit(node: WindowNode, splitId: string): WindowSplit | null {
    if (node.type === 'leaf') return null;
    if (node.id === splitId) return node;
    return findSplit(node.first, splitId) ?? findSplit(node.second, splitId);
  }

  /** Three levels: a row split whose second pane is a column split whose second pane is a row split. */
  function deepTree(): WindowNode {
    const { root, second } = twoWindowTree();
    const column = splitWindow(root, second.id, 'column', ['tab-d']);
    const lower = leafOf(splitOf(splitOf(column).second).second);
    return splitWindow(column, lower.id, 'row', ['tab-e']);
  }

  test('a single window fills the whole plane, and there is no divider', () => {
    const root = createInitialWindowTree(['tab-a']);
    const layout = layoutWindowTree(root);
    assert.equal(layout.windows.length, 1);
    assert.equal(layout.windows[0]!.id, root.id);
    assert.equal(layout.windows[0]!.window, root);
    assertRect(layout.windows[0]!.rect, { left: 0, top: 0, width: 1, height: 1 }, 'the lone window');
    assert.deepEqual(layout.splits, []);
  });

  test('a row split at 0.3 gives the first window 0.3 of the width and the second 0.7, both full height', () => {
    const { root, first, second } = twoWindowTree();
    const resized = resizeSplit(root, root.id, 0.3);
    const layout = layoutWindowTree(resized);
    assert.deepEqual(layout.windows.map((slot) => slot.id), [first.id, second.id]);
    assertRect(layout.windows[0]!.rect, { left: 0, top: 0, width: 0.3, height: 1 }, 'the first window');
    assertRect(layout.windows[1]!.rect, { left: 0.3, top: 0, width: 0.7, height: 1 }, 'the second window');
    assert.equal(layout.splits.length, 1);
    assert.equal(layout.splits[0]!.id, root.id);
    assert.equal(layout.splits[0]!.direction, 'row');
    assert.equal(layout.splits[0]!.ratio, 0.3);
    assertRect(layout.splits[0]!.rect, { left: 0, top: 0, width: 1, height: 1 }, 'the split');
  });

  test('a column split divides the height the same way', () => {
    const initial = createInitialWindowTree(['tab-a']);
    const split = splitWindow(initial, initial.id, 'column', ['tab-b']);
    const root = resizeSplit(split, split.id, 0.25);
    const layout = layoutWindowTree(root);
    assertRect(layout.windows[0]!.rect, { left: 0, top: 0, width: 1, height: 0.25 }, 'the upper window');
    assertRect(layout.windows[1]!.rect, { left: 0, top: 0.25, width: 1, height: 0.75 }, 'the lower window');
  });

  test('nested splits compose: an inner split divides the pane its parent gave it', () => {
    const { root, second } = twoWindowTree();
    const nested = splitWindow(root, second.id, 'column', ['tab-d']);
    const inner = splitOf(splitOf(nested).second);
    const resized = resizeSplit(nested, inner.id, 0.25);
    const layout = layoutWindowTree(resized);
    assertRect(layout.windows[0]!.rect, { left: 0, top: 0, width: 0.5, height: 1 }, 'the left window');
    assertRect(layout.windows[1]!.rect, { left: 0.5, top: 0, width: 0.5, height: 0.25 }, 'the upper right window');
    assertRect(layout.windows[2]!.rect, { left: 0.5, top: 0.25, width: 0.5, height: 0.75 }, 'the lower right window');
    const innerSlot = layout.splits.find((split) => split.id === inner.id);
    assert.ok(innerSlot);
    assertRect(innerSlot.rect, { left: 0.5, top: 0, width: 0.5, height: 1 }, 'the inner split');
  });

  test('every window appears exactly once, in document order, carrying its own leaf', () => {
    const root = deepTree();
    const layout = layoutWindowTree(root);
    const listed = listWindows(root);
    assert.deepEqual(layout.windows.map((slot) => slot.id), listed.map((leaf) => leaf.id));
    assert.equal(new Set(layout.windows.map((slot) => slot.id)).size, listed.length);
    layout.windows.forEach((slot, index) => assert.equal(slot.window, listed[index]));
    assert.equal(layout.splits.length, listed.length - 1);
    assert.equal(new Set(layout.splits.map((split) => split.id)).size, layout.splits.length);
  });

  test('the windows tile the plane: no overlap, and their areas sum to the whole', () => {
    const layout = layoutWindowTree(deepTree());
    const area = layout.windows.reduce((sum, slot) => sum + slot.rect.width * slot.rect.height, 0);
    assert.ok(Math.abs(area - 1) < EPSILON, `the windows cover ${area} of the plane`);
    for (const a of layout.windows) {
      for (const b of layout.windows) {
        if (a === b) continue;
        const overlapWidth = Math.min(a.rect.left + a.rect.width, b.rect.left + b.rect.width) - Math.max(a.rect.left, b.rect.left);
        const overlapHeight = Math.min(a.rect.top + a.rect.height, b.rect.top + b.rect.height) - Math.max(a.rect.top, b.rect.top);
        assert.ok(overlapWidth < EPSILON || overlapHeight < EPSILON, `${a.id} overlaps ${b.id}`);
      }
    }
  });

  test('every split rectangle contains exactly the windows of its subtree, and they fill it', () => {
    const root = deepTree();
    const layout = layoutWindowTree(root);
    for (const split of layout.splits) {
      const node = findSplit(root, split.id);
      assert.ok(node, `${split.id} is a split of the tree`);
      const memberIds = new Set(listWindows(node).map((leaf) => leaf.id));
      const members = layout.windows.filter((slot) => memberIds.has(slot.id));
      assert.equal(members.length, memberIds.size);
      let area = 0;
      for (const member of members) {
        assert.ok(member.rect.left >= split.rect.left - EPSILON, `${member.id} starts inside ${split.id}`);
        assert.ok(member.rect.top >= split.rect.top - EPSILON, `${member.id} starts inside ${split.id}`);
        assert.ok(member.rect.left + member.rect.width <= split.rect.left + split.rect.width + EPSILON, `${member.id} ends inside ${split.id}`);
        assert.ok(member.rect.top + member.rect.height <= split.rect.top + split.rect.height + EPSILON, `${member.id} ends inside ${split.id}`);
        area += member.rect.width * member.rect.height;
      }
      assert.ok(Math.abs(area - split.rect.width * split.rect.height) < EPSILON, `the windows of ${split.id} fill it`);
    }
  });

  test('a ratio outside [0.1, 0.9] is laid out clamped, exactly as resizeSplit would store it', () => {
    const left: WindowLeaf = { type: 'leaf', id: 'window-1', tabIds: ['tab-a'], activeTabId: 'tab-a' };
    const right: WindowLeaf = { type: 'leaf', id: 'window-2', tabIds: ['tab-b'], activeTabId: 'tab-b' };
    for (const [stored, expected] of [[0.02, 0.1], [1.5, 0.9], [-3, 0.1]] as const) {
      const root: WindowSplit = { type: 'split', id: 'split-1', direction: 'row', ratio: stored, first: left, second: right };
      const layout = layoutWindowTree(root);
      assert.equal(layout.splits[0]!.ratio, expected);
      assert.equal(layout.splits[0]!.ratio, splitOf(resizeSplit(root, 'split-1', stored)).ratio);
      assertRect(layout.windows[0]!.rect, { left: 0, top: 0, width: expected, height: 1 }, `the first window at ratio ${stored}`);
      assertRect(layout.windows[1]!.rect, { left: expected, top: 0, width: 1 - expected, height: 1 }, `the second window at ratio ${stored}`);
    }
  });

  test('a window keeps its id in the layout when the tree around it is rebuilt — the renderer keys its slot by it', () => {
    const initial = createInitialWindowTree(['tab-a']);
    const before = layoutWindowTree(initial).windows.map((slot) => slot.id);
    const split = splitWindow(initial, initial.id, 'row', ['tab-b']);
    const afterSplit = layoutWindowTree(split).windows.map((slot) => slot.id);
    assert.equal(afterSplit[0], before[0], 'the split window is still the same window');
    const fresh = afterSplit[1];
    const closed = closeWindow(split, initial.id);
    assert.ok(closed);
    assert.deepEqual(layoutWindowTree(closed).windows.map((slot) => slot.id), [fresh], 'the sibling keeps its id when it takes the space');
  });
});

describe('retainLaidOutWindows', () => {
  test('a closed window\'s entry is dropped and every laid-out window keeps its own', () => {
    const initial = createInitialWindowTree(['tab-a']);
    const split = splitWindow(initial, initial.id, 'row', ['tab-b']);
    const [first, second] = layoutWindowTree(split).windows.map((slot) => slot.id);
    const heights = new Map([[first!, 29], [second!, 31]]);
    const closed = closeWindow(split, second!);
    assert.ok(closed);
    const retained = retainLaidOutWindows(heights, layoutWindowTree(closed));
    assert.deepEqual([...retained], [[first!, 29]]);
    assert.deepEqual([...heights], [[first!, 29], [second!, 31]], 'the map handed in is never changed');
  });

  test('with every entry still laid out, the same map comes back, so a state setter renders nothing new', () => {
    const initial = createInitialWindowTree(['tab-a']);
    const heights = new Map([[initial.id, 29]]);
    assert.equal(retainLaidOutWindows(heights, layoutWindowTree(initial)), heights);
    const empty: ReadonlyMap<string, number> = new Map();
    assert.equal(retainLaidOutWindows(empty, layoutWindowTree(initial)), empty);
  });

  test('a window not measured yet is not invented: only existing entries are kept', () => {
    const initial = createInitialWindowTree(['tab-a']);
    const split = splitWindow(initial, initial.id, 'column', ['tab-b']);
    const retained = retainLaidOutWindows(new Map([[initial.id, 40]]), layoutWindowTree(split));
    assert.deepEqual([...retained], [[initial.id, 40]]);
  });
});

describe('parentSplit and enclosingSplit', () => {
  /** A window at the left; at the right, a window above another. */
  function threeWindows() {
    const { root, first, second } = twoWindowTree();
    const tree = splitWindow(root, second.id, 'column', ['tab-d']);
    const outer = splitOf(tree);
    const column = splitOf(outer.second);
    return { tree, left: first, upper: leafOf(column.first), lower: leafOf(column.second), outer, column };
  }

  test('the split that holds a window, and the side it is on', () => {
    const { tree, left, upper, lower, outer, column } = threeWindows();
    assert.deepEqual(parentSplit(tree, left.id), { split: outer, side: 'first' });
    assert.deepEqual(parentSplit(tree, upper.id), { split: column, side: 'first' });
    assert.deepEqual(parentSplit(tree, lower.id), { split: column, side: 'second' });
  });

  test('the nearest split that runs each way: side by side for widening, one above the other for height', () => {
    const { tree, left, lower, outer, column } = threeWindows();
    assert.deepEqual(enclosingSplit(tree, lower.id, 'row'), { split: outer, side: 'second' });
    assert.deepEqual(enclosingSplit(tree, lower.id, 'column'), { split: column, side: 'second' });
    assert.equal(enclosingSplit(tree, left.id, 'column'), null);
  });

  test('the whole tree, or a window not in it, has none', () => {
    const lone = createInitialWindowTree(['tab-a']);
    assert.equal(parentSplit(lone, (lone as WindowLeaf).id), null);
    assert.equal(enclosingSplit(lone, (lone as WindowLeaf).id, 'row'), null);
    assert.equal(parentSplit(twoWindowTree().root, 'window-99'), null);
  });
});
