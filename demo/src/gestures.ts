import {
  createDefaultSession,
  createLinkGroupWithTab,
  focusTab,
  linkGroupOf,
  listWindows,
  openTab,
  setTabLinkGroup,
  splitWindowWithTab,
  windowHoldingTab,
  type Session,
  type TabTypeLookup,
} from 'dotab/core';

import type { DocumentState, SharedCursor } from './tabs/documentTab.ts';

/**
 * Gestures of the demo's own, each one pure operation over the session made of the library's:
 * the program composes what it needs and dispatches the whole as one step.
 */

const documentState = (docId: string): DocumentState => ({ kind: 'document', docId, line: 0 });

/**
 * Opens a viewer and an outline over one document, side by side and already linked: the pair a
 * person would otherwise build by hand in four steps.
 */
export function openLinkedPair<S, G>(session: Session<S, G | SharedCursor>, docId: string, types: TabTypeLookup): Session<S, G | SharedCursor> {
  let next = openTab(session, { typeId: 'viewer', state: documentState(docId) as S }, types);
  const viewer = next.focusedTabId;
  const holder = viewer === null ? null : windowHoldingTab(next.tree, viewer);
  if (next === session || viewer === null || holder === null) return session;

  next = splitWindowWithTab(next, { windowId: holder.id, direction: 'row', typeId: 'outline', state: documentState(docId) as S }, types);
  const outline = next.focusedTabId;
  next = createLinkGroupWithTab(next, { tabId: viewer, scope: `doc:${docId}`, shared: { line: 0 } });
  const group = linkGroupOf(next, viewer);
  if (outline === null || outline === viewer || group === null) return next;
  return focusTab(setTabLinkGroup(next, { tabId: outline, groupId: group.id }), { tabId: viewer });
}

/** The desk of a first visit: a linked pair on the handbook, the notes behind the viewer, the tasks below the outline. */
export function firstVisit<S, G>(types: TabTypeLookup): Session<S, G | SharedCursor> {
  let session = openLinkedPair(createDefaultSession<S, G | SharedCursor>(), 'handbook', types);
  const windows = listWindows(session.tree);
  const left = windows[0];
  const right = windows[1];
  if (!left || !right) return session;
  const viewer = left.activeTabId;
  session = openTab(session, { typeId: 'notes', windowId: left.id }, types);
  session = splitWindowWithTab(session, { windowId: right.id, direction: 'column', typeId: 'tasks' }, types);
  return viewer === null ? session : focusTab(session, { tabId: viewer });
}
