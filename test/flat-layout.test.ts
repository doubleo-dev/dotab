/**
 * The flat layout the desk is drawn from (`layoutWindowTree` in `src/core/windowTree.ts`): windows,
 * dividers and tab bodies are each one keyed list on one plane, never nested inside the split
 * tree, so that a renderer keying its elements by id keeps everything mounted in a window while
 * the tree around it is restructured. These tests hold the model to what such a renderer relies
 * on: one slot per window and per split, absolute rectangles, stable ids and leaves, one window for
 * every open tab, and the per-window state it keeps pruned as windows leave.
 */

import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  layoutWindowTree,
  listWindows,
  resetWindowIdCounterForTests,
  retainLaidOutWindows,
  type LayoutRect,
  type WindowLayout,
  type WindowNode,
  type WindowSplit,
} from '../src/core/windowTree.ts';
import {
  closeTab,
  closeWindow,
  createDefaultSession,
  moveTab,
  openTab,
  resetTabIdCounterForTests,
  resizeWindow,
  splitWindowEmpty,
  splitWindowWithTab,
  type Session,
} from '../src/core/session.ts';
import { COLLAPSED_WINDOW_ID, projectSession } from '../src/core/collapse.ts';
import { TYPES } from './helpers/types.ts';

beforeEach(() => {
  resetTabIdCounterForTests();
  resetWindowIdCounterForTests();
});

const EPSILON = 1e-9;

function assertRect(actual: LayoutRect, expected: LayoutRect, label: string): void {
  for (const key of ['left', 'top', 'width', 'height'] as const) {
    assert.ok(Math.abs(actual[key] - expected[key]) < EPSILON, `${label}: ${key} is ${actual[key]}, expected ${expected[key]}`);
  }
}

function splitsOf(node: WindowNode): WindowSplit[] {
  if (node.type === 'leaf') return [];
  return [node, ...splitsOf(node.first), ...splitsOf(node.second)];
}

/**
 * Three windows: (notes, mail | calendar) over reports, tasks. The first split is a row, the
 * calendar's window is split in a column under it.
 */
function nestedSession(): Session {
  let session = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
  session = openTab(session, { typeId: 'mail' }, TYPES);
  session = splitWindowWithTab(session, { windowId: listWindows(session.tree)[0]!.id, direction: 'row', typeId: 'calendar' }, TYPES);
  session = splitWindowWithTab(session, { windowId: listWindows(session.tree)[1]!.id, direction: 'column', typeId: 'reports' }, TYPES);
  return openTab(session, { typeId: 'tasks' }, TYPES);
}

function slotIds(layout: WindowLayout): string[] {
  return layout.windows.map((slot) => slot.id);
}

describe('the windows are one flat list keyed by window id', () => {
  test('one slot per window, its id the window\'s, carrying the leaf itself', () => {
    const session = nestedSession();
    const layout = layoutWindowTree(session.tree);
    const leaves = listWindows(session.tree);
    assert.equal(layout.windows.length, leaves.length);
    layout.windows.forEach((slot, index) => {
      assert.equal(slot.id, slot.window.id);
      assert.equal(slot.window, leaves[index]);
    });
  });

  test('one divider slot per split, keyed by the split id, parents before their children', () => {
    const session = nestedSession();
    const layout = layoutWindowTree(session.tree);
    const splits = splitsOf(session.tree);
    assert.deepEqual(layout.splits.map((slot) => slot.id), splits.map((split) => split.id));
    assert.deepEqual(layout.splits.map((slot) => slot.direction), splits.map((split) => split.direction));
    assert.equal(layout.splits[0]!.id, session.tree.id, 'the root split comes first');
  });

  test('every rectangle is absolute on the plane, so the renderer places a slot without walking the tree', () => {
    const session = nestedSession();
    const inner = (session.tree as WindowSplit).second as WindowSplit;
    const resized = resizeWindow(resizeWindow(session, { splitId: session.tree.id, ratio: 0.4 }), { splitId: inner.id, ratio: 0.25 });
    const layout = layoutWindowTree(resized.tree);
    assertRect(layout.windows[0]!.rect, { left: 0, top: 0, width: 0.4, height: 1 }, 'the left window');
    assertRect(layout.windows[1]!.rect, { left: 0.4, top: 0, width: 0.6, height: 0.25 }, 'the upper right window');
    assertRect(layout.windows[2]!.rect, { left: 0.4, top: 0.25, width: 0.6, height: 0.75 }, 'the lower right window');
    assertRect(layout.splits[1]!.rect, { left: 0.4, top: 0, width: 0.6, height: 1 }, 'the inner split');
  });
});

describe('a divider lies on the boundary of its split\'s own rectangle', () => {
  test('the boundary is the split\'s own origin plus its ratio of its own extent, not of the plane', () => {
    const session = nestedSession();
    const inner = (session.tree as WindowSplit).second as WindowSplit;
    const resized = resizeWindow(resizeWindow(session, { splitId: session.tree.id, ratio: 0.3 }), { splitId: inner.id, ratio: 0.6 });
    const layout = layoutWindowTree(resized.tree);
    const [outerSlot, innerSlot] = layout.splits;
    const [left, upper, lower] = layout.windows;
    // A row split: the boundary is vertical, at its left plus ratio of its width.
    const outerBoundary = outerSlot!.rect.left + outerSlot!.ratio * outerSlot!.rect.width;
    assert.ok(Math.abs(left!.rect.left + left!.rect.width - outerBoundary) < EPSILON);
    assert.ok(Math.abs(upper!.rect.left - outerBoundary) < EPSILON);
    // A column split nested in the right pane: horizontal, at its top plus ratio of ITS height.
    const innerBoundary = innerSlot!.rect.top + innerSlot!.ratio * innerSlot!.rect.height;
    assert.ok(Math.abs(innerBoundary - 0.6) < EPSILON);
    assert.ok(Math.abs(upper!.rect.top + upper!.rect.height - innerBoundary) < EPSILON);
    assert.ok(Math.abs(lower!.rect.top - innerBoundary) < EPSILON);
    // Both panes of the inner split share its own horizontal extent, not the plane's.
    for (const pane of [upper!, lower!]) {
      assert.ok(Math.abs(pane.rect.left - innerSlot!.rect.left) < EPSILON);
      assert.ok(Math.abs(pane.rect.width - innerSlot!.rect.width) < EPSILON);
    }
  });
});

describe('a window keeps its slot while the desk is restructured around it', () => {
  test('a split opening beside it, on either side, keeps its id and the other windows\' leaves', () => {
    const session = nestedSession();
    const before = layoutWindowTree(session.tree);
    const target = before.windows[1]!;
    const after = layoutWindowTree(splitWindowEmpty(session, { windowId: target.id, direction: 'row' }).tree);
    assert.equal(after.windows.length, 4);
    for (const slot of before.windows) assert.ok(slotIds(after).includes(slot.id), `${slot.id} is still laid out`);
    const leftAlone = after.windows.find((slot) => slot.id === before.windows[0]!.id)!;
    assert.equal(leftAlone.window, before.windows[0]!.window, 'a window the split did not touch keeps its very leaf');

    const opened = splitWindowWithTab(session, { windowId: target.id, direction: 'column', placement: 'before', typeId: 'viewer' }, TYPES);
    const withBefore = layoutWindowTree(opened.tree);
    for (const slot of before.windows) assert.ok(slotIds(withBefore).includes(slot.id), `${slot.id} is still laid out`);
  });

  test('a sibling closing hands its space over and the survivors keep their ids', () => {
    const session = nestedSession();
    const before = layoutWindowTree(session.tree);
    const closed = closeWindow(session, { windowId: before.windows[1]!.id });
    assert.deepEqual(slotIds(layoutWindowTree(closed.tree)), [before.windows[0]!.id, before.windows[2]!.id]);
  });

  test('a tab moving in or out keeps both windows\' ids, and the third window\'s very leaf', () => {
    const session = nestedSession();
    const before = layoutWindowTree(session.tree);
    const [first, second, third] = before.windows;
    const moved = moveTab(session, { tabId: first!.window.tabIds[0]!, toWindowId: third!.id });
    const after = layoutWindowTree(moved.tree);
    assert.deepEqual(slotIds(after), slotIds(before));
    assert.equal(after.windows[1]!.window, second!.window);
  });

  test('a divider drag moves rectangles only: every slot keeps its id and its very leaf', () => {
    const session = nestedSession();
    const before = layoutWindowTree(session.tree);
    const after = layoutWindowTree(resizeWindow(session, { splitId: session.tree.id, ratio: 0.7 }).tree);
    assert.deepEqual(slotIds(after), slotIds(before));
    after.windows.forEach((slot, index) => assert.equal(slot.window, before.windows[index]!.window));
  });
});

describe('every open tab has its window\'s slot to be drawn over', () => {
  test('each tab record lies in exactly one laid-out window, and each window shows its active tab alone', () => {
    const session = nestedSession();
    const layout = layoutWindowTree(session.tree);
    for (const tab of session.tabs) {
      const holders = layout.windows.filter((slot) => slot.window.tabIds.includes(tab.id));
      assert.equal(holders.length, 1, `${tab.id} lies in one window`);
    }
    const shown = layout.windows.map((slot) => slot.window.activeTabId);
    assert.equal(new Set(shown).size, layout.windows.length, 'one tab shown per window');
    for (const [index, slot] of layout.windows.entries()) assert.ok(slot.window.tabIds.includes(shown[index]!));
  });

  test('the collapsed projection is laid out as one slot over the whole plane, with no divider', () => {
    const session = nestedSession();
    const layout = layoutWindowTree(projectSession(session, { collapsed: true }).tree);
    assert.deepEqual(slotIds(layout), [COLLAPSED_WINDOW_ID]);
    assertRect(layout.windows[0]!.rect, { left: 0, top: 0, width: 1, height: 1 }, 'the strip');
    assert.deepEqual(layout.splits, []);
    assert.deepEqual([...layout.windows[0]!.window.tabIds].sort(), session.tabs.map((tab) => tab.id).sort());
  });
});

describe('per-window state leaves with its window', () => {
  test('a window closed, or emptied and collapsed, drops out of the map; a split keeps the map as it was', () => {
    const session = nestedSession();
    const layout = layoutWindowTree(session.tree);
    const heights = new Map(layout.windows.map((slot, index) => [slot.id, 29 + index] as const));

    const closed = closeWindow(session, { windowId: layout.windows[0]!.id });
    assert.deepEqual([...retainLaidOutWindows(heights, layoutWindowTree(closed.tree)).keys()], [layout.windows[1]!.id, layout.windows[2]!.id]);

    const calendar = layout.windows[1]!.window.tabIds[0]!;
    const emptied = closeTab(session, { tabId: calendar });
    assert.deepEqual([...retainLaidOutWindows(heights, layoutWindowTree(emptied.tree)).keys()], [layout.windows[0]!.id, layout.windows[2]!.id]);

    const split = splitWindowEmpty(session, { windowId: layout.windows[0]!.id, direction: 'column' });
    assert.equal(retainLaidOutWindows(heights, layoutWindowTree(split.tree)), heights);
  });
});
