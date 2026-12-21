/**
 * The session model (`src/core/session.ts`): one immutable value holding the window tree, the open
 * tab records, the link groups and the focus, changed only by pure operations. The tab types the
 * operations resolve come from a small registry (`helpers/types.ts`), so the single-instance rule
 * and a type's starting state are tested as a program would meet them.
 */

import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  createDefaultSession,
  findTab,
  openTab,
  closeOtherTabs,
  closeTab,
  focusTab,
  lookupTabTypes,
  moveTab,
  moveTabIntoSplit,
  splitWindowWithTab,
  splitWindowEmpty,
  swapWindows,
  closeWindow,
  resizeWindow,
  renameTab,
  setTabState,
  updateTabState,
  mapTabStates,
  repairDuplicateTabIds,
  repairSession,
  resetTabIdCounterForTests,
  SESSION_VERSION,
  type LinkGroup,
  type Session,
  type TabRecord,
} from '../src/core/session.ts';
import {
  findWindow,
  listWindows,
  resetWindowIdCounterForTests,
  windowHoldingTab,
  type WindowNode,
  type WindowSplit,
} from '../src/core/windowTree.ts';
import { TYPES } from './helpers/types.ts';

beforeEach(() => {
  resetTabIdCounterForTests();
  resetWindowIdCounterForTests();
});

function firstWindowId(session: Session): string {
  return listWindows(session.tree)[0]!.id;
}

/** A session with two windows: a notes tab and a calendar tab split side by side, calendar focused. */
function twoWindowSession(): Session {
  const opened = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
  return splitWindowWithTab(opened, {
    windowId: firstWindowId(opened),
    direction: 'row',
    typeId: 'calendar',
  }, TYPES);
}

function group(id: string, members: readonly string[], extra: Partial<LinkGroup> = {}): LinkGroup {
  return { id, name: 'Amber', paletteIndex: 0, scope: null, members, shared: null, ...extra };
}

function tab(id: string, typeId: string, state: unknown = null): TabRecord {
  return { id, typeId, title: null, state };
}

describe('createDefaultSession', () => {
  test('one empty window, no tabs, no groups, nothing focused', () => {
    const session = createDefaultSession();
    assert.equal(session.version, 1);
    assert.equal(session.version, SESSION_VERSION);
    assert.equal(listWindows(session.tree).length, 1);
    assert.deepEqual(listWindows(session.tree)[0]!.tabIds, []);
    assert.deepEqual(session.tabs, []);
    assert.deepEqual(session.linkGroups, []);
    assert.equal(session.focusedTabId, null);
  });
});

describe('lookupTabTypes', () => {
  test('a registered id answers its rule; an id nobody registered answers nothing', () => {
    const lookup = lookupTabTypes([{ id: 'a' }, { id: 'b', multiInstance: true }]);
    assert.equal(lookup('b')?.multiInstance, true);
    assert.ok(lookup('a'));
    assert.equal(lookup('c') ?? null, null);
  });
});

describe('openTab', () => {
  test('a new tab lands in the target window with its state, becomes active there and takes focus', () => {
    const session = openTab(createDefaultSession(), { typeId: 'notes', state: { folder: 'inbox' } }, TYPES);
    assert.equal(session.tabs.length, 1);
    const opened = session.tabs[0]!;
    assert.equal(opened.typeId, 'notes');
    assert.deepEqual(opened.state, { folder: 'inbox' });
    assert.equal(opened.title, null);
    assert.equal(session.focusedTabId, opened.id);
    assert.equal(listWindows(session.tree)[0]!.activeTabId, opened.id);
    assert.deepEqual(listWindows(session.tree)[0]!.tabIds, [opened.id]);
  });

  test('a title given at opening is the tab\'s own', () => {
    const session = openTab(createDefaultSession(), { typeId: 'notes', title: 'Shopping' }, TYPES);
    assert.equal(session.tabs[0]!.title, 'Shopping');
  });

  test('with no window named, the tab joins the focused tab\'s window', () => {
    const session = twoWindowSession();
    const focusedWindow = windowHoldingTab(session.tree, session.focusedTabId!)!;
    const opened = openTab(session, { typeId: 'mail' }, TYPES);
    const newTab = opened.tabs[opened.tabs.length - 1]!;
    assert.equal(windowHoldingTab(opened.tree, newTab.id)!.id, focusedWindow.id);
  });

  test('with no window named and nothing focused, the tab joins the first window', () => {
    const session = { ...twoWindowSession(), focusedTabId: null };
    const opened = openTab(session, { typeId: 'mail' }, TYPES);
    const newTab = opened.tabs.at(-1)!;
    assert.equal(windowHoldingTab(opened.tree, newTab.id)!.id, firstWindowId(session));
  });

  test('an explicit windowId places the tab there instead', () => {
    const session = twoWindowSession();
    const other = listWindows(session.tree).find((w) => !w.tabIds.includes(session.focusedTabId!))!;
    const opened = openTab(session, { typeId: 'mail', windowId: other.id }, TYPES);
    const newTab = opened.tabs[opened.tabs.length - 1]!;
    assert.equal(windowHoldingTab(opened.tree, newTab.id)!.id, other.id);
  });

  test('an explicit windowId that names no window is a no-op returning the same reference', () => {
    const session = twoWindowSession();
    assert.equal(openTab(session, { typeId: 'mail', windowId: 'window-nope' }, TYPES), session);
  });

  test('reopening a single-instance type focuses the existing tab rather than duplicating it', () => {
    const session = twoWindowSession();
    const notes = session.tabs.find((record) => record.typeId === 'notes')!;
    assert.notEqual(session.focusedTabId, notes.id);
    const reopened = openTab(session, { typeId: 'notes' }, TYPES);
    assert.equal(reopened.tabs.length, session.tabs.length);
    assert.equal(reopened.focusedTabId, notes.id);
    assert.equal(windowHoldingTab(reopened.tree, notes.id)!.activeTabId, notes.id);
  });

  test('reopening the focused single-instance tab with no state asked for is a no-op returning the same reference', () => {
    const session = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    assert.equal(openTab(session, { typeId: 'notes' }, TYPES), session);
  });

  test('a multi-instance type opens a new tab every time', () => {
    const once = openTab(createDefaultSession(), { typeId: 'viewer' }, TYPES);
    const twice = openTab(once, { typeId: 'viewer' }, TYPES);
    assert.equal(twice.tabs.length, 2);
    assert.notEqual(twice.tabs[0]!.id, twice.tabs[1]!.id);
    assert.equal(twice.focusedTabId, twice.tabs[1]!.id);
  });

  test('a type whose rule says nothing of instances is single-instance', () => {
    const types = lookupTabTypes([{ id: 'plain' }, { id: 'explicit', multiInstance: false }]);
    for (const typeId of ['plain', 'explicit']) {
      const once = openTab(createDefaultSession(), { typeId }, types);
      assert.equal(openTab(once, { typeId }, types).tabs.length, 1, typeId);
    }
  });

  test('an unregistered type is a no-op returning the same reference', () => {
    const session = createDefaultSession();
    assert.equal(openTab(session, { typeId: 'no-such-type' }, TYPES), session);
  });
});

describe('a new tab\'s state', () => {
  test('the state given is the state held, even for a type with a starting state of its own', () => {
    const session = openTab(createDefaultSession(), { typeId: 'editor', state: { line: 40 } }, TYPES);
    assert.deepEqual(session.tabs[0]!.state, { line: 40 });
  });

  test('omitted, the tab starts from its type\'s initialState, made afresh for every tab', () => {
    const once = openTab(createDefaultSession(), { typeId: 'editor' }, TYPES);
    const twice = openTab(once, { typeId: 'editor' }, TYPES);
    assert.deepEqual(twice.tabs[0]!.state, { line: 1 });
    assert.deepEqual(twice.tabs[1]!.state, { line: 1 });
    assert.notEqual(twice.tabs[0]!.state, twice.tabs[1]!.state, 'two tabs never share one state object');
  });

  test('omitted, for a type with no initialState, the tab holds null', () => {
    const session = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    assert.equal(session.tabs[0]!.state, null);
  });

  test('null given is null held, not the type\'s starting state', () => {
    const session = openTab(createDefaultSession(), { typeId: 'editor', state: null }, TYPES);
    assert.equal(session.tabs[0]!.state, null);
  });

  test('a tab split open beside starts the same way', () => {
    const base = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const fromType = splitWindowWithTab(base, { windowId: firstWindowId(base), direction: 'row', typeId: 'settings' }, TYPES);
    assert.deepEqual(fromType.tabs.at(-1)!.state, { section: 'general' });
    const given = splitWindowWithTab(base, { windowId: firstWindowId(base), direction: 'row', typeId: 'viewer', state: { page: 2 } }, TYPES);
    assert.deepEqual(given.tabs.at(-1)!.state, { page: 2 });
    const none = splitWindowWithTab(base, { windowId: firstWindowId(base), direction: 'row', typeId: 'viewer' }, TYPES);
    assert.equal(none.tabs.at(-1)!.state, null);
  });
});

describe('a single-instance reopen that names what to show', () => {
  test('the existing tab is focused and handed the state asked for', () => {
    const session = twoWindowSession();
    const notes = session.tabs.find((record) => record.typeId === 'notes')!;
    const reopened = openTab(session, { typeId: 'notes', state: { folder: 'archive' } }, TYPES);
    assert.equal(reopened.tabs.length, session.tabs.length);
    assert.equal(reopened.focusedTabId, notes.id);
    assert.deepEqual(findTab(reopened, notes.id)!.state, { folder: 'archive' });
  });

  test('a reopen with no state keeps what the tab showed', () => {
    const session = openTab(twoWindowSession(), { typeId: 'notes', state: { folder: 'archive' } }, TYPES);
    const notes = session.tabs.find((record) => record.typeId === 'notes')!;
    const reopened = openTab(focusTab(session, { tabId: session.tabs[1]!.id }), { typeId: 'notes' }, TYPES);
    assert.deepEqual(findTab(reopened, notes.id)!.state, { folder: 'archive' });
  });

  test('a reopen of the focused tab with the state it already holds is a no-op returning the same reference', () => {
    const session = openTab(createDefaultSession(), { typeId: 'notes', state: { folder: 'inbox', unread: true } }, TYPES);
    assert.equal(openTab(session, { typeId: 'notes', state: { unread: true, folder: 'inbox' } }, TYPES), session);
  });

  test('splitWindowWithTab hands the existing tab the state too, and splits nothing', () => {
    const session = twoWindowSession();
    const notes = session.tabs.find((record) => record.typeId === 'notes')!;
    const attempted = splitWindowWithTab(session, {
      windowId: firstWindowId(session), direction: 'column', typeId: 'notes', state: { folder: 'sent' },
    }, TYPES);
    assert.equal(listWindows(attempted.tree).length, 2);
    assert.equal(attempted.focusedTabId, notes.id);
    assert.deepEqual(findTab(attempted, notes.id)!.state, { folder: 'sent' });
  });
});

describe('closeOtherTabs', () => {
  test('every other tab of the window goes, with its record and its group membership; the tab is left in front and focused', () => {
    let session = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    session = openTab(session, { typeId: 'mail' }, TYPES);
    session = openTab(session, { typeId: 'calendar' }, TYPES);
    const [notes, mail, calendar] = session.tabs.map((record) => record.id) as [string, string, string];
    session = { ...session, linkGroups: [group('lg-1', [mail]), group('lg-2', [notes, calendar])] };

    const closed = closeOtherTabs(session, { tabId: notes });
    const window = listWindows(closed.tree)[0]!;
    assert.deepEqual(window.tabIds, [notes]);
    assert.equal(window.activeTabId, notes);
    assert.equal(closed.focusedTabId, notes);
    assert.deepEqual(closed.tabs.map((record) => record.id), [notes]);
    assert.deepEqual(closed.linkGroups.map((linkGroup) => [linkGroup.id, linkGroup.members]), [['lg-2', [notes]]]);
  });

  test('the tabs of other windows stay', () => {
    const session = twoWindowSession();
    const notes = session.tabs.find((record) => record.typeId === 'notes')!.id;
    const withMail = openTab(session, { typeId: 'mail', windowId: firstWindowId(session) }, TYPES);
    const closed = closeOtherTabs(withMail, { tabId: notes });
    assert.deepEqual(closed.tabs.map((record) => record.typeId).sort(), ['calendar', 'notes']);
    assert.equal(listWindows(closed.tree).length, 2);
  });

  test("a window's only tab, and a tab that is not open, are no-ops returning the same reference", () => {
    const session = twoWindowSession();
    assert.equal(closeOtherTabs(session, { tabId: session.tabs[0]!.id }), session);
    assert.equal(closeOtherTabs(session, { tabId: 'tab-99' }), session);
  });
});

describe('closeTab', () => {
  test('the record goes, the window stays even when emptied, and focus falls to the strip neighbour', () => {
    const base = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const both = openTab(base, { typeId: 'mail' }, TYPES);
    const mail = both.tabs.find((record) => record.typeId === 'mail')!;
    const notes = both.tabs.find((record) => record.typeId === 'notes')!;

    const closed = closeTab(both, { tabId: mail.id });
    assert.equal(findTab(closed, mail.id), null);
    assert.equal(closed.focusedTabId, notes.id);

    const emptied = closeTab(closed, { tabId: notes.id });
    assert.equal(emptied.tabs.length, 0);
    assert.equal(listWindows(emptied.tree).length, 1);
    assert.equal(emptied.focusedTabId, null);
  });

  test('closing a tab that is not focused leaves the focus where it is', () => {
    const base = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const both = openTab(base, { typeId: 'mail' }, TYPES);
    const notes = both.tabs.find((record) => record.typeId === 'notes')!;
    const closed = closeTab(both, { tabId: notes.id });
    assert.equal(closed.focusedTabId, both.focusedTabId);
  });

  test('closing a tab strips its link-group membership and prunes a group thereby emptied', () => {
    const base = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const tabId = base.tabs[0]!.id;
    const lonely = group('lg-1', [tabId], { scope: 'doc-1' });
    const shared = group('lg-2', [tabId, 'tab-elsewhere'], { name: 'Cyan', paletteIndex: 1, scope: 'doc-2' });
    const withGroups: Session = { ...base, linkGroups: [lonely, shared] };

    const closed = closeTab(withGroups, { tabId });
    assert.deepEqual(closed.linkGroups.map((linkGroup) => linkGroup.id), ['lg-2']);
    assert.deepEqual(closed.linkGroups[0]!.members, ['tab-elsewhere']);
  });

  test('a group the closed tab was not in keeps its reference', () => {
    const base = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const other = group('lg-1', ['tab-elsewhere']);
    const closed = closeTab({ ...base, linkGroups: [other] }, { tabId: base.tabs[0]!.id });
    assert.equal(closed.linkGroups[0], other);
  });

  test('an unknown tab is a no-op returning the same reference', () => {
    const session = twoWindowSession();
    assert.equal(closeTab(session, { tabId: 'nonexistent' }), session);
  });
});

describe('focusTab', () => {
  test('focusing a tab moves the session focus and activates it in its window strip', () => {
    const session = twoWindowSession();
    const notes = session.tabs.find((record) => record.typeId === 'notes')!;
    const focused = focusTab(session, { tabId: notes.id });
    assert.equal(focused.focusedTabId, notes.id);
    assert.equal(windowHoldingTab(focused.tree, notes.id)!.activeTabId, notes.id);
  });

  test('a tab behind another in its strip comes to the front of it', () => {
    const both = openTab(openTab(createDefaultSession(), { typeId: 'notes' }, TYPES), { typeId: 'mail' }, TYPES);
    const notes = both.tabs[0]!;
    assert.notEqual(listWindows(both.tree)[0]!.activeTabId, notes.id);
    const focused = focusTab(both, { tabId: notes.id });
    assert.equal(listWindows(focused.tree)[0]!.activeTabId, notes.id);
  });

  test('an unknown tab, or the tab already focused and shown, is a no-op returning the same reference', () => {
    const session = twoWindowSession();
    assert.equal(focusTab(session, { tabId: 'nonexistent' }), session);
    assert.equal(focusTab(session, { tabId: session.focusedTabId! }), session);
  });
});

describe('moveTab', () => {
  test('a tab moves into another window and becomes active there', () => {
    const session = twoWindowSession();
    const notes = session.tabs.find((record) => record.typeId === 'notes')!;
    const target = windowHoldingTab(session.tree, session.focusedTabId!)!;
    const moved = moveTab(session, { tabId: notes.id, toWindowId: target.id });
    const holder = windowHoldingTab(moved.tree, notes.id)!;
    assert.equal(holder.id, target.id);
    assert.equal(holder.activeTabId, notes.id);
    assert.equal(moved.tabs.length, session.tabs.length);
  });

  test('naming the tab\'s own window with an index reorders within the strip', () => {
    const base = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const both = openTab(base, { typeId: 'mail' }, TYPES);
    const windowId = firstWindowId(both);
    const mail = both.tabs.find((record) => record.typeId === 'mail')!;
    const reordered = moveTab(both, { tabId: mail.id, toWindowId: windowId, index: 0 });
    assert.equal(findWindow(reordered.tree, windowId)!.tabIds[0], mail.id);
  });

  test('an index places the tab within the other window\'s strip', () => {
    const two = twoWindowSession();
    const second = listWindows(two.tree)[1]!.id;
    const session = openTab(two, { typeId: 'mail', windowId: second }, TYPES);
    const notes = session.tabs.find((record) => record.typeId === 'notes')!;
    const moved = moveTab(session, { tabId: notes.id, toWindowId: second, index: 1 });
    assert.equal(findWindow(moved.tree, second)!.tabIds[1], notes.id);
  });

  test('the tree-level no-ops return the same session reference', () => {
    const session = twoWindowSession();
    const notes = session.tabs.find((record) => record.typeId === 'notes')!;
    const own = windowHoldingTab(session.tree, notes.id)!;
    assert.equal(moveTab(session, { tabId: 'nonexistent', toWindowId: own.id }), session);
    assert.equal(moveTab(session, { tabId: notes.id, toWindowId: own.id }), session);
    assert.equal(moveTab(session, { tabId: notes.id, toWindowId: own.id, index: 0 }), session);
    assert.equal(moveTab(session, { tabId: notes.id, toWindowId: 'nonexistent' }), session);
  });
});

describe('splitWindowWithTab', () => {
  test('the window splits and the new tab sits alone in the new half, focused', () => {
    const opened = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const split = splitWindowWithTab(opened, {
      windowId: firstWindowId(opened),
      direction: 'column',
      typeId: 'reports',
    }, TYPES);
    assert.equal(split.tabs.length, 2);
    const newTab = split.tabs[1]!;
    assert.equal(split.focusedTabId, newTab.id);
    const root = split.tree as WindowSplit;
    assert.equal(root.type, 'split');
    assert.equal(root.direction, 'column');
    assert.deepEqual(windowHoldingTab(split.tree, newTab.id)!.tabIds, [newTab.id]);
  });

  test('the new half is after (right or below) by default, before (left or above) with placement before', () => {
    const opened = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const windowId = firstWindowId(opened);
    const after = splitWindowWithTab(opened, { windowId, direction: 'row', typeId: 'reports' }, TYPES);
    const afterRoot = after.tree as WindowSplit;
    assert.equal(listWindows(afterRoot.first)[0]!.id, windowId);
    assert.deepEqual(listWindows(afterRoot.second)[0]!.tabIds, [after.focusedTabId]);

    const explicitAfter = splitWindowWithTab(opened, { windowId, direction: 'row', placement: 'after', typeId: 'reports' }, TYPES);
    assert.equal(listWindows((explicitAfter.tree as WindowSplit).first)[0]!.id, windowId);

    const before = splitWindowWithTab(opened, { windowId, direction: 'row', placement: 'before', typeId: 'reports' }, TYPES);
    const beforeRoot = before.tree as WindowSplit;
    assert.deepEqual(listWindows(beforeRoot.first)[0]!.tabIds, [before.focusedTabId]);
    assert.equal(listWindows(beforeRoot.second)[0]!.id, windowId);
  });

  test('a single-instance reopen focuses the existing tab and splits nothing', () => {
    const session = twoWindowSession();
    const notes = session.tabs.find((record) => record.typeId === 'notes')!;
    const attempted = splitWindowWithTab(session, {
      windowId: firstWindowId(session),
      direction: 'row',
      typeId: 'notes',
    }, TYPES);
    assert.equal(attempted.tabs.length, session.tabs.length);
    assert.equal(listWindows(attempted.tree).length, listWindows(session.tree).length);
    assert.equal(attempted.focusedTabId, notes.id);
  });

  test('an unregistered type or a missing window is a no-op returning the same reference', () => {
    const session = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    assert.equal(
      splitWindowWithTab(session, { windowId: firstWindowId(session), direction: 'row', typeId: 'no-such-type' }, TYPES),
      session,
    );
    assert.equal(
      splitWindowWithTab(session, { windowId: 'nonexistent', direction: 'row', typeId: 'reports' }, TYPES),
      session,
    );
  });
});

describe('splitWindowEmpty', () => {
  test('the window splits with a fresh empty window beside it and focus stays put', () => {
    const session = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const split = splitWindowEmpty(session, { windowId: firstWindowId(session), direction: 'row' });
    const windows = listWindows(split.tree);
    assert.equal(windows.length, 2);
    assert.deepEqual(windows[1]!.tabIds, []);
    assert.equal(windows[1]!.activeTabId, null);
    assert.equal(split.focusedTabId, session.focusedTabId);
    assert.equal(split.tabs, session.tabs);
  });

  test('an unknown window is a no-op returning the same reference', () => {
    const session = twoWindowSession();
    assert.equal(splitWindowEmpty(session, { windowId: 'nonexistent', direction: 'row' }), session);
  });
});

describe('swapWindows', () => {
  test('two windows trade their tab lists without changing the grid shape', () => {
    const session = twoWindowSession();
    const [first, second] = listWindows(session.tree);
    const swapped = swapWindows(session, { sourceWindowId: first!.id, targetWindowId: second!.id });
    const after = listWindows(swapped.tree);
    assert.deepEqual(after[0]!.tabIds, second!.tabIds);
    assert.deepEqual(after[1]!.tabIds, first!.tabIds);
    assert.equal(swapped.focusedTabId, session.focusedTabId);
  });

  test('a missing window or a self-swap is a no-op returning the same reference', () => {
    const session = twoWindowSession();
    const windowId = firstWindowId(session);
    assert.equal(swapWindows(session, { sourceWindowId: windowId, targetWindowId: windowId }), session);
    assert.equal(swapWindows(session, { sourceWindowId: windowId, targetWindowId: 'nonexistent' }), session);
  });
});

describe('closeWindow', () => {
  test('the window goes with its tab records; the sibling keeps the space and takes focus', () => {
    const session = twoWindowSession();
    const focusedWindow = listWindows(session.tree).find((w) => w.tabIds.includes(session.focusedTabId!))!;
    const other = listWindows(session.tree).find((w) => w.id !== focusedWindow.id)!;

    const closed = closeWindow(session, { windowId: focusedWindow.id });
    assert.equal(listWindows(closed.tree).length, 1);
    assert.equal(listWindows(closed.tree)[0]!.id, other.id);
    assert.equal(closed.tabs.length, session.tabs.length - focusedWindow.tabIds.length);
    assert.equal(closed.focusedTabId, other.activeTabId);
  });

  test('closing a window the focus is not in leaves the focus where it is', () => {
    const session = twoWindowSession();
    const unfocused = listWindows(session.tree).find((w) => !w.tabIds.includes(session.focusedTabId!))!;
    const closed = closeWindow(session, { windowId: unfocused.id });
    assert.equal(closed.focusedTabId, session.focusedTabId);
  });

  test('with the sibling showing nothing, focus falls to the first window still showing a tab', () => {
    // (notes | empty) beside calendar, notes focused: closing notes' window leaves its empty sibling.
    const two = twoWindowSession();
    const notesWindow = firstWindowId(two);
    const split = splitWindowEmpty(two, { windowId: notesWindow, direction: 'column' });
    const notes = split.tabs.find((record) => record.typeId === 'notes')!;
    const calendar = split.tabs.find((record) => record.typeId === 'calendar')!;
    const focused = focusTab(split, { tabId: notes.id });
    const closed = closeWindow(focused, { windowId: notesWindow });
    assert.equal(closed.focusedTabId, calendar.id);
  });

  test('a closed window strips its tabs from link groups and prunes a group thereby emptied', () => {
    const session = twoWindowSession();
    const focusedWindow = listWindows(session.tree).find((w) => w.tabIds.includes(session.focusedTabId!))!;
    const doomedTabId = focusedWindow.tabIds[0]!;
    const closed = closeWindow({ ...session, linkGroups: [group('lg-1', [doomedTabId], { scope: 'doc-1' })] }, { windowId: focusedWindow.id });
    assert.deepEqual(closed.linkGroups, []);
  });

  test('closing the last window leaves one fresh empty window, never a blank desk', () => {
    const session = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const closed = closeWindow(session, { windowId: firstWindowId(session) });
    assert.equal(listWindows(closed.tree).length, 1);
    assert.deepEqual(listWindows(closed.tree)[0]!.tabIds, []);
    assert.deepEqual(closed.tabs, []);
    assert.equal(closed.focusedTabId, null);
  });

  test('an unknown window is a no-op returning the same reference', () => {
    const session = twoWindowSession();
    assert.equal(closeWindow(session, { windowId: 'nonexistent' }), session);
  });
});

describe('resizeWindow', () => {
  test('the split ratio moves and clamps to [0.1, 0.9]', () => {
    const session = twoWindowSession();
    const splitId = (session.tree as WindowSplit).id;
    assert.equal((resizeWindow(session, { splitId, ratio: 0.25 }).tree as WindowSplit).ratio, 0.25);
    assert.equal((resizeWindow(session, { splitId, ratio: -3 }).tree as WindowSplit).ratio, 0.1);
    assert.equal((resizeWindow(session, { splitId, ratio: 42 }).tree as WindowSplit).ratio, 0.9);
  });

  test('an unknown split is a no-op returning the same reference', () => {
    const session = twoWindowSession();
    assert.equal(resizeWindow(session, { splitId: 'nonexistent', ratio: 0.5 }), session);
  });

  test('a ratio that is not a number is a no-op returning the same reference', () => {
    const session = twoWindowSession();
    assert.equal(resizeWindow(session, { splitId: (session.tree as WindowSplit).id, ratio: Number.NaN }), session);
  });
});

describe('setTabState', () => {
  test('a tab\'s state is replaced wholesale and survives in the record; the other records keep their reference', () => {
    const session = openTab(openTab(createDefaultSession(), { typeId: 'viewer' }, TYPES), { typeId: 'viewer' }, TYPES);
    const [first, second] = session.tabs;
    const changed = setTabState(session, { tabId: first!.id, state: { document: 'doc-1', page: 4 } });
    assert.deepEqual(findTab(changed, first!.id)!.state, { document: 'doc-1', page: 4 });
    assert.equal(findTab(changed, second!.id), second);
    assert.equal(changed.tree, session.tree);
  });

  test('an unknown tab is a no-op returning the same reference', () => {
    const session = openTab(createDefaultSession(), { typeId: 'viewer' }, TYPES);
    assert.equal(setTabState(session, { tabId: 'nonexistent', state: { page: 1 } }), session);
  });

  test('an equal value is a no-op returning the same reference, whatever the order of its keys', () => {
    const session = openTab(createDefaultSession(), { typeId: 'viewer', state: { document: 'doc-1', view: { page: 4, zoom: 2 } } }, TYPES);
    const tabId = session.tabs[0]!.id;
    assert.equal(setTabState(session, { tabId, state: session.tabs[0]!.state }), session);
    assert.equal(setTabState(session, { tabId, state: { document: 'doc-1', view: { page: 4, zoom: 2 } } }), session);
    assert.equal(setTabState(session, { tabId, state: { view: { zoom: 2, page: 4 }, document: 'doc-1' } }), session);
    assert.notEqual(setTabState(session, { tabId, state: { document: 'doc-1', view: { page: 5, zoom: 2 } } }), session);
  });
});

describe('updateTabState', () => {
  test('the update is handed the state the tab holds now, and its answer becomes the state', () => {
    const session = openTab(createDefaultSession(), { typeId: 'editor' }, TYPES);
    const tabId = session.tabs[0]!.id;
    const seen: unknown[] = [];
    const updated = updateTabState(session, {
      tabId,
      update: (state) => {
        seen.push(state);
        return { line: (state as { line: number }).line + 9 };
      },
    });
    assert.deepEqual(seen, [{ line: 1 }]);
    assert.deepEqual(findTab(updated, tabId)!.state, { line: 10 });
  });

  test('an unknown tab is a no-op that never calls the update; an equal answer is a no-op too', () => {
    const session = openTab(createDefaultSession(), { typeId: 'editor' }, TYPES);
    let calls = 0;
    assert.equal(updateTabState(session, { tabId: 'nonexistent', update: (state) => { calls += 1; return state; } }), session);
    assert.equal(calls, 0);
    assert.equal(updateTabState(session, { tabId: session.tabs[0]!.id, update: () => ({ line: 1 }) }), session);
  });
});

describe('mapTabStates', () => {
  test('every tab\'s state passes through the function with its record; only a changed one gets a new record', () => {
    let session = openTab(createDefaultSession(), { typeId: 'viewer', state: { server: 'old.example', page: 1 } }, TYPES);
    session = openTab(session, { typeId: 'viewer', state: { server: 'new.example', page: 2 } }, TYPES);
    session = openTab(session, { typeId: 'notes' }, TYPES);
    const seen: string[] = [];
    const mapped = mapTabStates(session, (state, record) => {
      seen.push(record.id);
      const held = state as { server?: string } | null;
      return held !== null && held.server === 'old.example' ? { ...held, server: 'new.example' } : state;
    });
    assert.deepEqual(seen, session.tabs.map((record) => record.id));
    assert.deepEqual(mapped.tabs[0]!.state, { server: 'new.example', page: 1 });
    assert.equal(mapped.tabs[1], session.tabs[1]);
    assert.equal(mapped.tabs[2], session.tabs[2]);
    assert.equal(mapped.tree, session.tree);
  });

  test('a session nothing changed in comes back as the same reference, an equal copy counting as no change', () => {
    let session = openTab(createDefaultSession(), { typeId: 'viewer', state: { a: 1, b: [1, 2] } }, TYPES);
    session = openTab(session, { typeId: 'notes' }, TYPES);
    assert.equal(mapTabStates(session, (state) => state), session);
    assert.equal(mapTabStates(session, (state) => structuredClone(state)), session);
    const empty = createDefaultSession();
    assert.equal(mapTabStates(empty, (state) => state), empty);
  });
});

describe('renameTab', () => {
  test('a title override is set and cleared back to the type default', () => {
    const session = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const tabId = session.tabs[0]!.id;
    const named = renameTab(session, { tabId, title: 'Shopping' });
    assert.equal(findTab(named, tabId)!.title, 'Shopping');
    const cleared = renameTab(named, { tabId, title: null });
    assert.equal(findTab(cleared, tabId)!.title, null);
  });

  test('an unknown tab or an unchanged title is a no-op returning the same reference', () => {
    const session = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    assert.equal(renameTab(session, { tabId: 'nonexistent', title: 'x' }), session);
    assert.equal(renameTab(session, { tabId: session.tabs[0]!.id, title: null }), session);
    const named = renameTab(session, { tabId: session.tabs[0]!.id, title: 'Shopping' });
    assert.equal(renameTab(named, { tabId: session.tabs[0]!.id, title: 'Shopping' }), named);
  });
});

describe('ids after a reload: the counters restart, the session does not', () => {
  /** A session as persistence hands it back: ids minted by an earlier page load. */
  function persistedSession(): Session {
    return {
      version: 1,
      tree: {
        type: 'split',
        id: 'split-2',
        direction: 'row',
        ratio: 0.5,
        first: { type: 'leaf', id: 'window-1', tabIds: ['tab-1'], activeTabId: 'tab-1' },
        second: { type: 'leaf', id: 'window-3', tabIds: ['tab-2'], activeTabId: 'tab-2' },
      },
      tabs: [tab('tab-1', 'calendar'), tab('tab-2', 'viewer')],
      linkGroups: [],
      focusedTabId: 'tab-2',
    };
  }

  test('opening a tab mints an id no existing tab carries, and THAT tab is the one shown and focused', () => {
    const session = openTab(persistedSession(), { typeId: 'notes', windowId: 'window-1' }, TYPES);
    assert.equal(session.tabs.length, 3);
    const ids = session.tabs.map((record) => record.id);
    assert.equal(new Set(ids).size, 3, `tab ids must be unique, got ${ids.join(', ')}`);
    const opened = session.tabs.find((record) => record.typeId === 'notes')!;
    assert.notEqual(opened.id, 'tab-1');
    assert.notEqual(opened.id, 'tab-2');
    assert.equal(session.focusedTabId, opened.id);
    assert.equal(findWindow(session.tree, 'window-1')!.activeTabId, opened.id);
    // The record a strip resolves for the new id is the new tab, not the calendar.
    assert.equal(findTab(session, opened.id)!.typeId, 'notes');
  });

  test('an id a strip still names is not minted again, even without a record', () => {
    const stale: Session = {
      ...persistedSession(),
      tree: { type: 'leaf', id: 'window-1', tabIds: ['tab-1', 'tab-3'], activeTabId: 'tab-1' },
      tabs: [tab('tab-1', 'calendar')],
      focusedTabId: 'tab-1',
    };
    const session = openTab(openTab(stale, { typeId: 'viewer' }, TYPES), { typeId: 'viewer' }, TYPES);
    const minted = session.tabs.slice(1).map((record) => record.id);
    assert.ok(!minted.includes('tab-1') && !minted.includes('tab-3'), `minted ${minted.join(', ')}`);
    assert.equal(new Set(minted).size, 2);
  });

  test('a split after a reload mints window and split ids clear of the persisted ones', () => {
    const session = splitWindowEmpty(persistedSession(), { windowId: 'window-3', direction: 'column' });
    const ids = listWindows(session.tree).map((window) => window.id);
    assert.equal(ids.length, 3);
    assert.equal(new Set(ids).size, 3, `window ids must be unique, got ${ids.join(', ')}`);
    assert.ok(findWindow(session.tree, 'window-1'));
    assert.ok(findWindow(session.tree, 'window-3'));
  });

  test('a multi-instance type opened twice after a reload gets two distinct ids', () => {
    const once = openTab(persistedSession(), { typeId: 'viewer', windowId: 'window-3' }, TYPES);
    const twice = openTab(once, { typeId: 'viewer', windowId: 'window-3' }, TYPES);
    const ids = twice.tabs.map((record) => record.id);
    assert.equal(ids.length, 4);
    assert.equal(new Set(ids).size, 4, `tab ids must be unique, got ${ids.join(', ')}`);
  });
});

describe('an emptied window leaves the desk when it has a sibling', () => {
  test('closing the last tab of a split window collapses the split; focus falls to the sibling', () => {
    const session = twoWindowSession();
    const [first, second] = listWindows(session.tree);
    const calendar = second!.activeTabId!;
    const closed = closeTab(session, { tabId: calendar });
    assert.equal(closed.tree.type, 'leaf');
    assert.equal(listWindows(closed.tree)[0]!.id, first!.id);
    assert.equal(closed.focusedTabId, first!.activeTabId);
    assert.equal(findTab(closed, calendar), null);
  });

  test('closing the last tab of the ORIGINAL window hands the desk to the new half', () => {
    const session = twoWindowSession();
    const [first, second] = listWindows(session.tree);
    const notes = first!.activeTabId!;
    const closed = closeTab(focusTab(session, { tabId: notes }), { tabId: notes });
    assert.equal(closed.tree.type, 'leaf');
    assert.equal(listWindows(closed.tree)[0]!.id, second!.id);
    assert.equal(closed.focusedTabId, second!.activeTabId);
  });

  test('closing the focused tab whose window collapses beside an empty sibling: focus falls to the first tab shown anywhere', () => {
    // (notes | empty) beside calendar: notes' window empties and collapses into the empty window.
    const two = twoWindowSession();
    const notesWindow = firstWindowId(two);
    const split = splitWindowEmpty(two, { windowId: notesWindow, direction: 'column' });
    const notes = split.tabs.find((record) => record.typeId === 'notes')!;
    const calendar = split.tabs.find((record) => record.typeId === 'calendar')!;
    const closed = closeTab(focusTab(split, { tabId: notes.id }), { tabId: notes.id });
    assert.equal(findWindow(closed.tree, notesWindow), null, 'the emptied window left the desk');
    assert.equal(listWindows(closed.tree).length, 2);
    assert.equal(closed.focusedTabId, calendar.id);
  });

  test('the focus prefers the sibling\'s tab over an earlier window\'s', () => {
    // calendar beside (notes | mail): closing mail, focused, hands the focus to notes, not calendar.
    let session = openTab(createDefaultSession(), { typeId: 'calendar' }, TYPES);
    session = splitWindowWithTab(session, { windowId: firstWindowId(session), direction: 'row', typeId: 'notes' }, TYPES);
    const notes = session.focusedTabId!;
    session = splitWindowWithTab(session, { windowId: windowHoldingTab(session.tree, notes)!.id, direction: 'column', typeId: 'mail' }, TYPES);
    const closed = closeTab(session, { tabId: session.focusedTabId! });
    assert.equal(closed.focusedTabId, notes);
  });

  test('closing the last tab of the lone window keeps that window, empty — the empty desk', () => {
    const opened = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const closed = closeTab(opened, { tabId: opened.focusedTabId! });
    assert.equal(closed.tree.type, 'leaf');
    assert.deepEqual(listWindows(closed.tree)[0]!.tabIds, []);
    assert.equal(closed.focusedTabId, null);
  });

  test('closing a tab in a window that keeps other tabs leaves the split alone', () => {
    const two = twoWindowSession();
    const windowId = firstWindowId(two);
    const session = openTab(two, { typeId: 'viewer', windowId }, TYPES);
    assert.equal(findWindow(session.tree, windowId)!.tabIds.length, 2);
    const closed = closeTab(session, { tabId: session.focusedTabId! });
    assert.equal(closed.tree.type, 'split');
    assert.equal(findWindow(closed.tree, windowId)!.tabIds.length, 1);
  });

  test('dragging the last tab out of a window collapses that window too', () => {
    const session = twoWindowSession();
    const [first, second] = listWindows(session.tree);
    const calendar = second!.activeTabId!;
    const moved = moveTab(session, { tabId: calendar, toWindowId: first!.id });
    assert.equal(moved.tree.type, 'leaf');
    const lone = listWindows(moved.tree)[0]!;
    assert.equal(lone.id, first!.id);
    assert.deepEqual(lone.tabIds, [first!.activeTabId, calendar]);
    assert.equal(lone.activeTabId, calendar);
  });

  test('a fresh split still opens empty beside its origin — the inline launcher is for that window', () => {
    const opened = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const split = splitWindowEmpty(opened, { windowId: firstWindowId(opened), direction: 'row' });
    const windows = listWindows(split.tree);
    assert.equal(windows.length, 2);
    assert.deepEqual(windows[1]!.tabIds, []);
  });
});

describe('moveTabIntoSplit: dragging a tab onto a window edge', () => {
  /** One window holding notes and calendar, in that order. */
  function oneWindowTwoTabs(): Session {
    const opened = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    return openTab(opened, { typeId: 'calendar' }, TYPES);
  }

  test("'row' + 'after' splits the window with the tab alone on the right, focused", () => {
    const session = oneWindowTwoTabs();
    const windowId = firstWindowId(session);
    const [notes, calendar] = findWindow(session.tree, windowId)!.tabIds;
    const split = moveTabIntoSplit(session, { tabId: calendar!, windowId, direction: 'row', placement: 'after' });
    const root = split.tree as WindowSplit;
    assert.equal(root.type, 'split');
    assert.equal(root.direction, 'row');
    assert.deepEqual(listWindows(root.first)[0]!.tabIds, [notes]);
    assert.deepEqual(listWindows(root.second)[0]!.tabIds, [calendar]);
    assert.equal(split.focusedTabId, calendar);
    assert.equal(windowHoldingTab(split.tree, calendar!)!.activeTabId, calendar);
  });

  test("'column' + 'before' puts the tab's new window above", () => {
    const session = oneWindowTwoTabs();
    const windowId = firstWindowId(session);
    const [notes, calendar] = findWindow(session.tree, windowId)!.tabIds;
    const split = moveTabIntoSplit(session, { tabId: notes!, windowId, direction: 'column', placement: 'before' });
    const root = split.tree as WindowSplit;
    assert.equal(root.direction, 'column');
    assert.deepEqual(listWindows(root.first)[0]!.tabIds, [notes]);
    assert.deepEqual(listWindows(root.second)[0]!.tabIds, [calendar]);
    assert.equal(listWindows(root.second)[0]!.id, windowId);
  });

  test('a tab from another window splits the target, and its emptied source window collapses', () => {
    const session = twoWindowSession();
    const [first, second] = listWindows(session.tree);
    const calendar = second!.activeTabId!;
    const split = moveTabIntoSplit(session, { tabId: calendar, windowId: first!.id, direction: 'column', placement: 'after' });
    const windows = listWindows(split.tree);
    assert.equal(windows.length, 2, 'the emptied source went; the target split in two');
    assert.equal(findWindow(split.tree, second!.id), null);
    assert.deepEqual(windows[0]!.tabIds, [first!.activeTabId]);
    assert.deepEqual(windows[1]!.tabIds, [calendar]);
    assert.equal(split.tabs.length, 2, 'no record is lost');
  });

  test('a tab from another window that keeps other tabs leaves its source in place', () => {
    const two = twoWindowSession();
    const [first, second] = listWindows(two.tree);
    const session = openTab(two, { typeId: 'mail', windowId: second!.id }, TYPES);
    const mail = session.focusedTabId!;
    const split = moveTabIntoSplit(session, { tabId: mail, windowId: first!.id, direction: 'row', placement: 'before' });
    assert.equal(listWindows(split.tree).length, 3);
    assert.deepEqual(findWindow(split.tree, second!.id)!.tabIds, second!.tabIds);
    assert.deepEqual(listWindows(split.tree)[0]!.tabIds, [mail]);
  });

  test("a window's only tab dropped on that same window is a no-op (same reference)", () => {
    const opened = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const windowId = firstWindowId(opened);
    const same = moveTabIntoSplit(opened, { tabId: opened.focusedTabId!, windowId, direction: 'row', placement: 'after' });
    assert.equal(same, opened);
  });

  test('an unknown tab or window is a no-op (same reference)', () => {
    const session = oneWindowTwoTabs();
    const windowId = firstWindowId(session);
    assert.equal(moveTabIntoSplit(session, { tabId: 'tab-nope', windowId, direction: 'row', placement: 'after' }), session);
    assert.equal(moveTabIntoSplit(session, { tabId: session.focusedTabId!, windowId: 'window-nope', direction: 'row', placement: 'after' }), session);
  });
});

/**
 * A session persisted before ids were minted clear of it can hold two records under one id: the
 * first record rendered wherever the id appeared, so the later one was unreachable and a
 * single-instance type focusing "the existing tab" showed another surface.
 */
describe('repairDuplicateTabIds', () => {
  function duplicated(): Session {
    return {
      version: 1,
      tree: {
        type: 'split', id: 'split-1', direction: 'row', ratio: 0.5,
        first: { type: 'leaf', id: 'window-1', tabIds: ['tab-1', 'tab-2'], activeTabId: 'tab-2' },
        second: { type: 'leaf', id: 'window-2', tabIds: ['tab-2'], activeTabId: 'tab-2' },
      },
      tabs: [tab('tab-1', 'notes'), tab('tab-2', 'calendar'), tab('tab-2', 'reports')],
      linkGroups: [group('lg-1', ['tab-2'])],
      focusedTabId: 'tab-2',
    };
  }

  test('a session with unique ids is returned as the same object', () => {
    const session = createDefaultSession();
    assert.equal(repairDuplicateTabIds(session), session);
    const two = twoWindowSession();
    assert.equal(repairDuplicateTabIds(two), two);
  });

  test('the later record is re-minted and takes the id\'s later occurrence in the tree, so both tabs are reachable', () => {
    const repaired = repairDuplicateTabIds(duplicated());
    const ids = repaired.tabs.map((record) => record.id);
    assert.equal(new Set(ids).size, ids.length, 'every record answers to its own id');
    const reports = repaired.tabs.find((record) => record.typeId === 'reports')!;
    assert.notEqual(reports.id, 'tab-2');
    assert.notEqual(reports.id, 'tab-1');
    assert.equal(repaired.tabs.find((record) => record.typeId === 'calendar')!.id, 'tab-2', 'the first record keeps the id');
    const second = findWindow(repaired.tree, 'window-2')!;
    assert.deepEqual(second.tabIds, [reports.id], 'the second occurrence became the re-minted tab');
    assert.equal(second.activeTabId, reports.id, 'a window that showed the old id now shows the record it held');
    assert.deepEqual(findWindow(repaired.tree, 'window-1')!.tabIds, ['tab-1', 'tab-2']);
    assert.equal(repaired.focusedTabId, 'tab-2', 'the focus keeps naming the first record');
    assert.deepEqual(repaired.linkGroups[0]!.members, ['tab-2'], 'so do the link groups');
    // Opening the single-instance type now focuses the reports tab, not the calendar.
    const opened = openTab(repaired, { typeId: 'reports' }, TYPES);
    assert.equal(opened.focusedTabId, reports.id);
    assert.equal(findTab(opened, opened.focusedTabId!)!.typeId, 'reports');
  });

  test('a duplicate the tree lists only once is appended to the window that held the id, never dropped', () => {
    const session = duplicated();
    const once: Session = {
      ...session,
      tree: { type: 'leaf', id: 'window-1', tabIds: ['tab-1', 'tab-2'], activeTabId: 'tab-2' },
    };
    const repaired = repairDuplicateTabIds(once);
    const reports = repaired.tabs.find((record) => record.typeId === 'reports')!;
    assert.deepEqual(findWindow(repaired.tree, 'window-1')!.tabIds, ['tab-1', 'tab-2', reports.id]);
    assert.equal(repaired.tabs.length, 3);
  });

  test('a third record under the same id is re-minted too and lands on a strip of a window that held the id', () => {
    const session = duplicated();
    const thrice: Session = { ...session, tabs: [...session.tabs, tab('tab-2', 'mail')] };
    const repaired = repairDuplicateTabIds(thrice);
    const ids = repaired.tabs.map((record) => record.id);
    assert.equal(new Set(ids).size, 4, 'every record answers to its own id');
    const mail = repaired.tabs.find((record) => record.typeId === 'mail')!;
    const holders = listWindows(repaired.tree).filter((window) => window.tabIds.includes(mail.id)).map((window) => window.id);
    assert.equal(holders.length, 1, 'the record is on one strip');
    assert.ok(['window-1', 'window-2'].includes(holders[0]!), `it joined ${holders[0]}`);
    const everyId = listWindows(repaired.tree).flatMap((window) => window.tabIds);
    for (const id of ids) assert.ok(everyId.includes(id), `${id} is on a strip`);
  });
});

/** A session whose every record is held once, built by hand: a fixture for the repair clauses. */
function handBuilt(tree: WindowNode, tabs: readonly TabRecord[], extra: Partial<Session> = {}): Session {
  return { version: 1, tree, tabs, linkGroups: [], focusedTabId: tabs[0]?.id ?? null, ...extra };
}

describe('repairSession', () => {
  test('a strip id without a record is dropped, and a window that showed it shows its strip\'s first', () => {
    const shown = repairSession(handBuilt(
      { type: 'leaf', id: 'window-1', tabIds: ['tab-1', 'ghost', 'tab-2'], activeTabId: 'ghost' },
      [tab('tab-1', 'notes'), tab('tab-2', 'mail')],
    ));
    assert.deepEqual(listWindows(shown.tree)[0]!.tabIds, ['tab-1', 'tab-2']);
    assert.equal(listWindows(shown.tree)[0]!.activeTabId, 'tab-1');

    const behind = repairSession(handBuilt(
      { type: 'leaf', id: 'window-1', tabIds: ['ghost', 'tab-1', 'tab-2'], activeTabId: 'tab-2' },
      [tab('tab-1', 'notes'), tab('tab-2', 'mail')],
    ));
    assert.deepEqual(listWindows(behind.tree)[0]!.tabIds, ['tab-1', 'tab-2']);
    assert.equal(listWindows(behind.tree)[0]!.activeTabId, 'tab-2');
  });

  test('an id held by two windows stays only in the first in document order', () => {
    const repaired = repairSession(handBuilt(
      {
        type: 'split', id: 'split-1', direction: 'row', ratio: 0.5,
        first: { type: 'leaf', id: 'window-1', tabIds: ['tab-1', 'tab-2'], activeTabId: 'tab-2' },
        second: { type: 'leaf', id: 'window-2', tabIds: ['tab-2', 'tab-3'], activeTabId: 'tab-2' },
      },
      [tab('tab-1', 'notes'), tab('tab-2', 'mail'), tab('tab-3', 'calendar')],
    ));
    const holders = listWindows(repaired.tree).filter((window) => window.tabIds.includes('tab-2')).map((window) => window.id);
    assert.deepEqual(holders, ['window-1']);
    assert.deepEqual(findWindow(repaired.tree, 'window-2')!.tabIds, ['tab-3']);
    assert.equal(findWindow(repaired.tree, 'window-2')!.activeTabId, 'tab-3');
    assert.equal(findWindow(repaired.tree, 'window-1')!.activeTabId, 'tab-2');
  });

  test('an id twice on one strip is held once', () => {
    const repaired = repairSession(handBuilt(
      { type: 'leaf', id: 'window-1', tabIds: ['tab-1', 'tab-2', 'tab-1'], activeTabId: 'tab-1' },
      [tab('tab-1', 'notes'), tab('tab-2', 'mail')],
    ));
    assert.deepEqual(listWindows(repaired.tree)[0]!.tabIds, ['tab-1', 'tab-2']);
  });

  test('an active tab not on its strip falls to the strip\'s first; an empty strip shows none; a strip showing none shows its first', () => {
    const repaired = repairSession(handBuilt(
      {
        type: 'split', id: 'split-1', direction: 'row', ratio: 0.5,
        first: { type: 'leaf', id: 'window-1', tabIds: ['tab-1', 'tab-2'], activeTabId: 'tab-3' },
        second: {
          type: 'split', id: 'split-2', direction: 'column', ratio: 0.5,
          first: { type: 'leaf', id: 'window-2', tabIds: [], activeTabId: 'tab-3' },
          second: { type: 'leaf', id: 'window-3', tabIds: ['tab-3'], activeTabId: null },
        },
      },
      [tab('tab-1', 'notes'), tab('tab-2', 'mail'), tab('tab-3', 'calendar')],
    ));
    assert.equal(findWindow(repaired.tree, 'window-1')!.activeTabId, 'tab-1');
    assert.equal(findWindow(repaired.tree, 'window-2')!.activeTabId, null);
    assert.equal(findWindow(repaired.tree, 'window-3')!.activeTabId, 'tab-3');
  });

  test('a record no window holds joins the end of the first window, which keeps showing what it showed', () => {
    const repaired = repairSession(handBuilt(
      {
        type: 'split', id: 'split-1', direction: 'row', ratio: 0.5,
        first: { type: 'leaf', id: 'window-1', tabIds: ['tab-1', 'tab-2'], activeTabId: 'tab-2' },
        second: { type: 'leaf', id: 'window-2', tabIds: ['tab-3'], activeTabId: 'tab-3' },
      },
      [tab('tab-1', 'notes'), tab('tab-4', 'tasks'), tab('tab-2', 'mail'), tab('tab-3', 'calendar'), tab('tab-5', 'reports')],
    ));
    assert.deepEqual(findWindow(repaired.tree, 'window-1')!.tabIds, ['tab-1', 'tab-2', 'tab-4', 'tab-5']);
    assert.equal(findWindow(repaired.tree, 'window-1')!.activeTabId, 'tab-2');
    assert.deepEqual(findWindow(repaired.tree, 'window-2')!.tabIds, ['tab-3']);
    assert.equal(repaired.tabs.length, 5, 'no tab is lost');
  });

  test('a record found again in an empty first window is the one it shows', () => {
    const repaired = repairSession(handBuilt(
      {
        type: 'split', id: 'split-1', direction: 'row', ratio: 0.5,
        first: { type: 'leaf', id: 'window-1', tabIds: [], activeTabId: null },
        second: { type: 'leaf', id: 'window-2', tabIds: ['tab-1'], activeTabId: 'tab-1' },
      },
      [tab('tab-1', 'notes'), tab('tab-2', 'mail')],
    ));
    assert.deepEqual(findWindow(repaired.tree, 'window-1')!.tabIds, ['tab-2']);
    assert.equal(findWindow(repaired.tree, 'window-1')!.activeTabId, 'tab-2');
  });

  test('a group member that is not open leaves the group, and a group left empty is pruned', () => {
    const keeps = group('lg-1', ['tab-1', 'ghost'], { scope: 'doc-1' });
    const empties = group('lg-2', ['ghost'], { name: 'Cyan', paletteIndex: 1 });
    const alreadyEmpty = group('lg-3', [], { name: 'Violet', paletteIndex: 2 });
    const sound = group('lg-4', ['tab-2'], { name: 'Lime', paletteIndex: 3 });
    const repaired = repairSession(handBuilt(
      { type: 'leaf', id: 'window-1', tabIds: ['tab-1', 'tab-2'], activeTabId: 'tab-1' },
      [tab('tab-1', 'notes'), tab('tab-2', 'mail')],
      { linkGroups: [keeps, empties, alreadyEmpty, sound] },
    ));
    assert.deepEqual(repaired.linkGroups.map((linkGroup) => linkGroup.id), ['lg-1', 'lg-4']);
    assert.deepEqual(repaired.linkGroups[0], { ...keeps, members: ['tab-1'] });
    assert.equal(repaired.linkGroups[1], sound, 'a sound group keeps its reference');
  });

  test('a group with no member at all is pruned, even where no member is stray', () => {
    const sound = group('lg-2', ['tab-1'], { name: 'Cyan', paletteIndex: 1 });
    const repaired = repairSession(handBuilt(
      { type: 'leaf', id: 'window-1', tabIds: ['tab-1'], activeTabId: 'tab-1' },
      [tab('tab-1', 'notes')],
      { linkGroups: [group('lg-1', []), sound] },
    ));
    assert.deepEqual(repaired.linkGroups, [sound]);
  });

  test('a focus naming no open tab falls to the first tab shown', () => {
    const repaired = repairSession(handBuilt(
      {
        type: 'split', id: 'split-1', direction: 'row', ratio: 0.5,
        first: { type: 'leaf', id: 'window-1', tabIds: [], activeTabId: null },
        second: { type: 'leaf', id: 'window-2', tabIds: ['tab-1', 'tab-2'], activeTabId: 'tab-2' },
      },
      [tab('tab-1', 'notes'), tab('tab-2', 'mail')],
      { focusedTabId: 'tab-gone' },
    ));
    assert.equal(repaired.focusedTabId, 'tab-2');
  });

  test('a focus naming no open tab on a desk showing nothing is null', () => {
    const repaired = repairSession(handBuilt({ type: 'leaf', id: 'window-1', tabIds: [], activeTabId: null }, [], { focusedTabId: 'tab-gone' }));
    assert.equal(repaired.focusedTabId, null);
  });

  test('a sound session comes back as the same reference, splits and groups included', () => {
    let session = twoWindowSession();
    session = splitWindowEmpty(session, { windowId: firstWindowId(session), direction: 'column' });
    session = openTab(session, { typeId: 'viewer', state: { page: 3 } }, TYPES);
    const sound: Session = { ...session, linkGroups: [group('lg-1', [session.tabs[0]!.id, session.tabs[2]!.id])] };
    assert.equal(repairSession(sound), sound);
    const fresh = createDefaultSession();
    assert.equal(repairSession(fresh), fresh);
  });

  test('a session with no focus but open tabs is left as it is', () => {
    const unfocused: Session = { ...twoWindowSession(), focusedTabId: null };
    const repaired = repairSession(unfocused);
    assert.equal(repaired, unfocused);
    assert.equal(repaired.focusedTabId, null);
  });

  test('duplicate records are repaired first, so the repaired session\'s every record is reachable', () => {
    const repaired = repairSession(handBuilt(
      { type: 'leaf', id: 'window-1', tabIds: ['tab-1'], activeTabId: 'tab-1' },
      [tab('tab-1', 'notes'), tab('tab-1', 'mail')],
    ));
    const ids = repaired.tabs.map((record) => record.id);
    assert.equal(new Set(ids).size, 2);
    assert.deepEqual(listWindows(repaired.tree)[0]!.tabIds, ids);
  });
});
