/**
 * The collapsed projection (`src/core/collapse.ts`): below the breakpoint one strip reaches every
 * open tab, and projecting uncollapsed again gives back the session's own tree, because the
 * session itself is never mutated. Exercised on nested trees built through the session operations.
 */

import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  projectSession, collapsedDropTarget, collapsedHomeWindowId, sessionWindowId, COLLAPSED_WINDOW_ID, stackTree,
} from '../src/core/collapse.ts';
import {
  closeWindow,
  createDefaultSession,
  focusTab,
  moveTab,
  moveTabIntoSplit,
  openTab,
  resizeWindow,
  splitWindowEmpty,
  splitWindowWithTab,
  swapWindows,
  resetTabIdCounterForTests,
  type Session,
} from '../src/core/session.ts';
import { layoutWindowTree, listWindows, resetWindowIdCounterForTests, windowHoldingTab, type WindowLeaf } from '../src/core/windowTree.ts';
import { TYPES } from './helpers/types.ts';

beforeEach(() => {
  resetTabIdCounterForTests();
  resetWindowIdCounterForTests();
});

/**
 * Three windows in a nested tree: (notes, mail | calendar) over reports, tasks, five tabs in all
 * with two sharing the first strip and the focus on tasks, in the third window.
 */
function nestedSession(): Session {
  let session = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
  session = openTab(session, { typeId: 'mail' }, TYPES);
  const firstWindow = listWindows(session.tree)[0]!.id;
  session = splitWindowWithTab(session, { windowId: firstWindow, direction: 'row', typeId: 'calendar' }, TYPES);
  const secondWindow = listWindows(session.tree)[1]!.id;
  session = splitWindowWithTab(session, { windowId: secondWindow, direction: 'column', typeId: 'reports' }, TYPES);
  session = openTab(session, { typeId: 'tasks' }, TYPES);
  return session;
}

describe('projectSession, uncollapsed', () => {
  test('the plan carries the session tree and focus unchanged, by reference', () => {
    const session = nestedSession();
    const plan = projectSession(session, { collapsed: false });
    assert.equal(plan.collapsed, false);
    assert.equal(plan.tree, session.tree);
    assert.equal(plan.focusedTabId, session.focusedTabId);
  });
});

describe('projectSession, stacked', () => {
  const shape = (session: Session) => layoutWindowTree(projectSession(session, { collapsed: false, stacked: true }).tree);

  test('every window is drawn, each the whole width, the left one above and the right one below', () => {
    const session = nestedSession();
    const { windows, splits } = shape(session);
    assert.deepEqual(windows.map((slot) => slot.id), listWindows(session.tree).map((window) => window.id));
    assert.ok(windows.every((slot) => slot.rect.left === 0 && slot.rect.width === 1));
    assert.ok(windows.every((slot, at) => at === 0 || slot.rect.top > windows[at - 1]!.rect.top));
    assert.deepEqual(splits.map((split) => split.direction), ['column', 'column']);
  });

  test('the session is not touched: drawn as it is again, it has its divisions across, by reference', () => {
    const session = nestedSession();
    const before = structuredClone(session);
    const plan = projectSession(session, { collapsed: false, stacked: true });
    assert.deepEqual([plan.stacked, plan.collapsed, plan.focusedTabId], [true, false, session.focusedTabId]);
    assert.deepEqual(session, before);
    const wide = projectSession(session, { collapsed: false, stacked: false });
    assert.equal(wide.tree, session.tree);
    assert.equal(wide.stacked, false);
  });

  test('a divider dragged there moves the session\'s own split, whose ratio the wide desk then has', () => {
    const session = nestedSession();
    const [outer] = shape(session).splits;
    const moved = resizeWindow(session, { splitId: outer!.id, ratio: 0.7 });
    assert.equal(shape(moved).windows[0]!.rect.height, 0.7);
    const wide = layoutWindowTree(moved.tree);
    assert.equal(wide.splits.find((split) => split.id === outer!.id)!.direction, 'row');
    assert.equal(wide.windows[0]!.rect.width, 0.7);
  });

  test('a tree with no division across is itself, and the same tree has one stacked form', () => {
    let down = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    assert.equal(stackTree(down.tree), down.tree);
    down = splitWindowWithTab(down, { windowId: listWindows(down.tree)[0]!.id, direction: 'column', typeId: 'mail' }, TYPES);
    assert.equal(stackTree(down.tree), down.tree);
    const { tree } = nestedSession();
    assert.notEqual(stackTree(tree), tree);
    assert.equal(stackTree(tree), stackTree(tree));
  });

  test('collapsed wins over stacked', () => {
    const plan = projectSession(nestedSession(), { collapsed: true, stacked: true });
    assert.deepEqual([plan.collapsed, plan.stacked, listWindows(plan.tree).length], [true, false, 1]);
  });
});

describe('projectSession, collapsed', () => {
  test('one strip holds every open tab in depth-first window order, strip order preserved', () => {
    const session = nestedSession();
    const plan = projectSession(session, { collapsed: true });
    assert.equal(plan.collapsed, true);
    const windows = listWindows(plan.tree);
    assert.equal(windows.length, 1);
    assert.equal(windows[0]!.id, COLLAPSED_WINDOW_ID);
    const expectedOrder = listWindows(session.tree).flatMap((window) => window.tabIds);
    assert.deepEqual(windows[0]!.tabIds, expectedOrder);
    assert.deepEqual([...windows[0]!.tabIds].sort(), session.tabs.map((tab) => tab.id).sort());
  });

  test('focus survives: the focused tab is the collapsed strip\'s active tab', () => {
    const session = nestedSession();
    const notes = session.tabs.find((tab) => tab.typeId === 'notes')!;
    const focused = focusTab(session, { tabId: notes.id });
    const plan = projectSession(focused, { collapsed: true });
    assert.equal(plan.focusedTabId, notes.id);
    assert.equal((plan.tree as WindowLeaf).activeTabId, notes.id);
  });

  test('with no focused tab, the first active tab in window order keeps the strip non-blank', () => {
    const session = nestedSession();
    const unfocused: Session = { ...session, focusedTabId: null };
    const plan = projectSession(unfocused, { collapsed: true });
    const firstActive = listWindows(session.tree).find((window) => window.activeTabId !== null)!.activeTabId;
    assert.equal((plan.tree as WindowLeaf).activeTabId, firstActive);
  });

  test('with no focus and the first window showing nothing, a later window\'s active tab is the strip\'s', () => {
    const session = nestedSession();
    const firstWindow = listWindows(session.tree)[0]!.id;
    const split = splitWindowEmpty({ ...session, focusedTabId: null }, { windowId: firstWindow, direction: 'row' });
    // The empty half's contents trade places with the first window's, so the first slot shows nothing.
    const reordered = swapWindows(split, { sourceWindowId: firstWindow, targetWindowId: listWindows(split.tree)[1]!.id });
    assert.deepEqual(listWindows(reordered.tree)[0]!.tabIds, []);
    const plan = projectSession(reordered, { collapsed: true });
    assert.equal((plan.tree as WindowLeaf).activeTabId, listWindows(reordered.tree)[1]!.activeTabId);
    assert.notEqual((plan.tree as WindowLeaf).activeTabId, null);
  });

  test('a focus that names no tab on the strip falls back to the first active tab', () => {
    const session = nestedSession();
    const plan = projectSession({ ...session, focusedTabId: 'tab-gone' }, { collapsed: true });
    assert.equal((plan.tree as WindowLeaf).activeTabId, listWindows(session.tree)[0]!.activeTabId);
  });

  test('a desk whose windows show nothing although they hold tabs shows the strip\'s first tab', () => {
    const session = nestedSession();
    const blank: Session = {
      ...session,
      focusedTabId: null,
      tree: { type: 'leaf', id: 'window-1', tabIds: ['tab-1', 'tab-2'], activeTabId: null },
    };
    assert.equal((projectSession(blank, { collapsed: true }).tree as WindowLeaf).activeTabId, 'tab-1');
  });

  test('an empty session collapses to one empty strip', () => {
    const plan = projectSession(createDefaultSession(), { collapsed: true });
    assert.deepEqual((plan.tree as WindowLeaf).tabIds, []);
    assert.equal((plan.tree as WindowLeaf).activeTabId, null);
  });
});

describe('collapse round-trip', () => {
  test('the session is never mutated, so widening restores the original splits by re-projection', () => {
    const session = nestedSession();
    const before = structuredClone(session);

    const collapsed = projectSession(session, { collapsed: true });
    assert.equal(listWindows(collapsed.tree).length, 1);
    assert.deepEqual(session, before);

    const widened = projectSession(session, { collapsed: false });
    assert.equal(widened.tree, session.tree);
    assert.deepEqual(widened.tree, before.tree);
    assert.equal(widened.focusedTabId, before.focusedTabId);
  });
});

/**
 * Below the breakpoint the one window on screen is the projection's own, and the session has
 * never held it. Every control of that window names it: the launcher, the two splits, the close
 * control, a tab dropped on the strip or on an edge. The session refuses an unknown window, so
 * each is resolved to the session's own windows before it reaches it.
 */
describe('the collapsed strip\'s actions land in the session\'s own windows', () => {
  const strip = (session: Session) => (projectSession(session, { collapsed: true }).tree as WindowLeaf).tabIds;
  const typesOf = (session: Session, ids: readonly string[]) => ids.map((id) => session.tabs.find((tab) => tab.id === id)!.typeId);

  test('the session refuses the projection\'s window id, in every action that names a window', () => {
    const session = nestedSession();
    const tab = session.tabs[0]!.id;
    assert.equal(openTab(session, { typeId: 'viewer', windowId: COLLAPSED_WINDOW_ID }, TYPES), session);
    assert.equal(splitWindowEmpty(session, { windowId: COLLAPSED_WINDOW_ID, direction: 'row' }), session);
    assert.equal(closeWindow(session, { windowId: COLLAPSED_WINDOW_ID }), session);
    assert.equal(moveTab(session, { tabId: tab, toWindowId: COLLAPSED_WINDOW_ID, index: 2 }), session);
    assert.equal(moveTabIntoSplit(session, { tabId: tab, windowId: COLLAPSED_WINDOW_ID, direction: 'row', placement: 'after' }), session);
  });

  test('the strip stands for the window of the tab it shows, else the first; a window of the session keeps its id', () => {
    const session = nestedSession();
    const windows = listWindows(session.tree);
    // The focused tab (tasks) is in the third window.
    assert.equal(collapsedHomeWindowId(session), windows[2]!.id);
    assert.equal(sessionWindowId(session, COLLAPSED_WINDOW_ID), windows[2]!.id);
    const notes = session.tabs.find((tab) => tab.typeId === 'notes')!;
    assert.equal(collapsedHomeWindowId(focusTab(session, { tabId: notes.id })), windows[0]!.id);
    assert.equal(collapsedHomeWindowId({ ...session, focusedTabId: null }), windows[0]!.id);
    for (const window of windows) assert.equal(sessionWindowId(session, window.id), window.id);
    const empty = createDefaultSession();
    assert.equal(collapsedHomeWindowId(empty), listWindows(empty.tree)[0]!.id);
  });

  test('the launcher opens a tab: beside the tab in front, and in front itself', () => {
    const session = nestedSession();
    const home = sessionWindowId(session, COLLAPSED_WINDOW_ID);
    const opened = openTab(session, { typeId: 'viewer', windowId: home }, TYPES);
    assert.equal(opened.tabs.length, session.tabs.length + 1);
    const added = opened.tabs.at(-1)!;
    assert.equal(added.typeId, 'viewer');
    assert.equal(windowHoldingTab(opened.tree, added.id)!.id, home);
    const plan = projectSession(opened, { collapsed: true });
    assert.equal((plan.tree as WindowLeaf).activeTabId, added.id);
    assert.ok((plan.tree as WindowLeaf).tabIds.includes(added.id));
    // And the first tab of an empty desk.
    const empty = createDefaultSession();
    const first = openTab(empty, { typeId: 'viewer', windowId: sessionWindowId(empty, COLLAPSED_WINDOW_ID) }, TYPES);
    assert.deepEqual(typesOf(first, strip(first)), ['viewer']);
  });

  test('a split and a close act on that window, as they would from it uncollapsed', () => {
    const session = nestedSession();
    const home = sessionWindowId(session, COLLAPSED_WINDOW_ID);
    const split = splitWindowEmpty(session, { windowId: home, direction: 'row' });
    assert.equal(listWindows(split.tree).length, 4);
    // An empty window holds no tab, so the strip is as it was; widening shows the new half.
    assert.deepEqual(strip(split), strip(session));
    const closed = closeWindow(session, { windowId: home });
    // The tabs that shared a window with the tab in front go with it; the others stay on the strip.
    assert.deepEqual(typesOf(closed, strip(closed)), ['notes', 'mail', 'calendar']);
    assert.equal(listWindows(closed.tree).length, 2);
  });

  test('a tab dropped on an edge splits that window with it', () => {
    const session = nestedSession();
    const notes = session.tabs.find((tab) => tab.typeId === 'notes')!;
    const moved = moveTabIntoSplit(session, {
      tabId: notes.id, windowId: sessionWindowId(session, COLLAPSED_WINDOW_ID), direction: 'column', placement: 'after',
    });
    assert.equal(moved.focusedTabId, notes.id);
    assert.equal(listWindows(moved.tree).length, 4);
    assert.deepEqual([...strip(moved)].sort(), [...strip(session)].sort());
  });

  test('a tab dropped on another takes its place in its window, as the same drop does uncollapsed', () => {
    const session = nestedSession();
    const windows = listWindows(session.tree);
    // The strip: notes, mail | calendar | reports, tasks.
    const ids = strip(session);
    assert.deepEqual(collapsedDropTarget(session, 0), { toWindowId: windows[0]!.id, index: 0 });
    assert.deepEqual(collapsedDropTarget(session, 2), { toWindowId: windows[1]!.id, index: 0 });
    assert.deepEqual(collapsedDropTarget(session, 4), { toWindowId: windows[2]!.id, index: 1 });
    // Past the last tab: the end of the last window that holds one. Before the first: the first place.
    assert.deepEqual(collapsedDropTarget(session, 99), { toWindowId: windows[2]!.id });
    assert.deepEqual(collapsedDropTarget(session, -3), { toWindowId: windows[0]!.id, index: 0 });

    // Within one window: a reorder.
    const reordered = moveTab(session, { tabId: ids[4]!, ...collapsedDropTarget(session, 3) });
    assert.deepEqual(strip(reordered), [ids[0], ids[1], ids[2], ids[4], ids[3]]);
    assert.equal(listWindows(reordered.tree).length, 3);
    // Onto a tab of another window: it joins that window, before the tab it was dropped on.
    const across = moveTab(session, { tabId: ids[0]!, ...collapsedDropTarget(session, 4) });
    assert.deepEqual(strip(across), [ids[1], ids[2], ids[3], ids[0], ids[4]]);
    assert.equal(windowHoldingTab(across.tree, ids[0]!)!.id, windows[2]!.id);
    // A window's only tab dropped elsewhere: its window leaves the desk, as it does uncollapsed.
    const emptied = moveTab(session, { tabId: ids[2]!, ...collapsedDropTarget(session, 0) });
    assert.deepEqual(strip(emptied), [ids[2], ids[0], ids[1], ids[3], ids[4]]);
    assert.equal(listWindows(emptied.tree).length, 2);
  });

  test('past the last tab, the last window that holds one, even when an empty window comes after it', () => {
    const session = nestedSession();
    const windows = listWindows(session.tree);
    const split = splitWindowEmpty(session, { windowId: windows[2]!.id, direction: 'row' });
    assert.deepEqual(listWindows(split.tree).at(-1)!.tabIds, []);
    assert.deepEqual(collapsedDropTarget(split, 99), { toWindowId: windows[2]!.id });
    const empty = createDefaultSession();
    assert.deepEqual(collapsedDropTarget(empty, 0), { toWindowId: listWindows(empty.tree)[0]!.id });
  });

  test('Close window on a desk of two windows of two would close two of the four tabs the strip shows, which is why the strip offers none', () => {
    let session = openTab(createDefaultSession(), { typeId: 'calendar' }, TYPES);
    session = openTab(session, { typeId: 'mail' }, TYPES);
    session = splitWindowWithTab(session, { windowId: listWindows(session.tree)[0]!.id, direction: 'row', typeId: 'reports' }, TYPES);
    session = openTab(session, { typeId: 'settings', windowId: listWindows(session.tree)[1]!.id }, TYPES);
    assert.equal(strip(session).length, 4);
    const closed = closeWindow(session, { windowId: collapsedHomeWindowId(session) });
    assert.equal(closed.tabs.length, 2);
  });
});
