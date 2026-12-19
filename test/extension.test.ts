/**
 * A value of the program's own beside the session's fields rides along: every operation carries
 * it untouched, the store writes it and the decoder reads it back. The documents promise this
 * (`docs/adopting.md`), and a program that keeps a desk-level value depends on it.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  createLinkGroupWithTab,
  driveLinkGroup,
  renameLinkGroup,
  rescopeLinkGroup,
  setTabLinkGroup,
} from '../src/core/linkGroups.ts';
import { createMemoryStore, decodeSession, encodeSession } from '../src/core/persistence.ts';
import {
  closeTab,
  closeWindow,
  createDefaultSession,
  focusTab,
  lookupTabTypes,
  mapTabStates,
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
  type Session,
} from '../src/core/session.ts';
import { listWindows } from '../src/core/windowTree.ts';

type Extended = Session<{ n: number } | null, { at: number }> & { readonly panel: { readonly open: boolean; readonly width: number } };

const TYPES = lookupTabTypes([{ id: 'notes' }, { id: 'viewer', multiInstance: true }]);
const PANEL = { open: true, width: 420 };

function start(): Extended {
  return { ...createDefaultSession<{ n: number } | null, { at: number }>(), panel: PANEL };
}

/** Whatever an operation answers still holds the program's own field, the very object. */
function keeps(session: Session<{ n: number } | null, { at: number }>): Extended {
  assert.equal((session as Extended).panel, PANEL);
  return session as Extended;
}

describe("a field of the program's own beside the session's", () => {
  test('is carried by every operation that changes the session', () => {
    let session = keeps(openTab(start(), { typeId: 'viewer', state: { n: 1 } }, TYPES));
    const first = session.focusedTabId!;
    const firstWindow = listWindows(session.tree)[0]!.id;
    session = keeps(openTab(session, { typeId: 'notes' }, TYPES));
    const notes = session.focusedTabId!;
    session = keeps(splitWindowWithTab(session, { windowId: firstWindow, direction: 'row', typeId: 'viewer' }, TYPES));
    const second = session.focusedTabId!;
    const secondWindow = listWindows(session.tree)[1]!.id;
    session = keeps(focusTab(session, { tabId: first }));
    session = keeps(moveTab(session, { tabId: notes, toWindowId: secondWindow }));
    session = keeps(moveTabIntoSplit(session, { tabId: notes, windowId: firstWindow, direction: 'column', placement: 'after' }));
    session = keeps(swapWindows(session, { sourceWindowId: firstWindow, targetWindowId: secondWindow }));
    session = keeps(splitWindowEmpty(session, { windowId: firstWindow, direction: 'row' }));
    session = keeps(resizeWindow(session, { splitId: session.tree.id, ratio: 0.3 }));
    session = keeps(renameTab(session, { tabId: first, title: 'Mine' }));
    session = keeps(setTabState(session, { tabId: first, state: { n: 2 } }));
    session = keeps(mapTabStates(session, (state) => (state === null ? null : { n: state.n + 1 })));
    session = keeps(createLinkGroupWithTab(session, { tabId: first, scope: 'a', shared: { at: 0 } }));
    const group = session.linkGroups[0]!.id;
    session = keeps(setTabLinkGroup(session, { tabId: second, groupId: group }));
    session = keeps(driveLinkGroup(session, { tabId: second, shared: { at: 7 } }));
    session = keeps(renameLinkGroup(session, { groupId: group, name: 'Pair' }));
    session = keeps(rescopeLinkGroup(session, { tabId: first, scope: 'b', shared: { at: 0 } }));
    session = keeps(closeTab(session, { tabId: notes }));
    session = keeps(closeWindow(session, { windowId: listWindows(session.tree)[0]!.id }));
    assert.equal(session.version, 1);
  });

  test('is written with the session and read back by the decoder', () => {
    const session = openTab(start(), { typeId: 'notes' }, TYPES) as Extended;
    const decoded = decodeSession<{ n: number } | null, { at: number }>(encodeSession(session));
    assert.deepEqual((decoded as Extended).panel, PANEL);
    assert.deepEqual(decoded, session);
  });

  test('is kept by a repair, and by a store', () => {
    const session = openTab(start(), { typeId: 'notes' }, TYPES) as Extended;
    const broken = { ...session, focusedTabId: 'tab-gone' };
    assert.equal((repairSession(broken) as Extended).panel, PANEL);
    const store = createMemoryStore<{ n: number } | null, { at: number }>();
    store.save(session);
    assert.equal((store.load() as Extended).panel, PANEL);
  });
});
