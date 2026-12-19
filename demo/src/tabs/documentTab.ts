import { useEffect } from 'react';

import { useTab } from 'dotab';

import { findDocument, type DemoDocument } from '../data.ts';

/** What a viewer and an outline keep: the document they show and the line they stand on. */
export interface DocumentState {
  readonly kind: 'document';
  readonly docId: string | null;
  readonly line: number;
}

/** What the tabs of one link group share: the line every member stands on. */
export interface SharedCursor {
  readonly line: number;
}

export const EMPTY_DOCUMENT_STATE: DocumentState = { kind: 'document', docId: null, line: 0 };

export function isDocumentState(value: unknown): value is DocumentState {
  if (typeof value !== 'object' || value === null) return false;
  const state = value as Partial<DocumentState>;
  return state.kind === 'document'
    && (state.docId === null || typeof state.docId === 'string')
    && typeof state.line === 'number' && Number.isInteger(state.line) && state.line >= 0;
}

/** What a link group over a document is scoped to. */
export const scopeOf = (docId: string | null): string | null => (docId === null ? null : `doc:${docId}`);

export interface DocumentCursor {
  readonly document: DemoDocument | null;
  readonly docId: string | null;
  /** The line this tab stands on: its group's while linked, its own otherwise. */
  readonly line: number;
  readonly linked: boolean;
  /** Moves the cursor: every linked tab follows. */
  readonly setLine: (line: number) => void;
  /** Turns to another document, and every linked tab with it. */
  readonly setDocument: (docId: string | null) => void;
}

/**
 * The cursor a viewer and an outline share. This is the whole of the pattern for tabs that move
 * together: the group's shared state is the truth while the tab is linked, the tab's own state
 * otherwise, and one function moves whichever it is.
 */
export function useDocumentCursor(): DocumentCursor {
  const tab = useTab<DocumentState, SharedCursor>();
  const state = isDocumentState(tab.tab.state) ? tab.tab.state : EMPTY_DOCUMENT_STATE;
  const group = tab.linkGroup;
  const line = group ? group.shared.line : state.line;

  // While linked the tab's own line follows the group's, so that leaving the group keeps the
  // place: nothing jumps under the person's hand.
  const { setState } = tab;
  useEffect(() => {
    if (group && state.line !== line) setState({ ...state, line });
  }, [group, state, line, setState]);

  // A tab that joins a group over another document turns to that document.
  const groupDocId = group?.scope?.startsWith('doc:') ? group.scope.slice('doc:'.length) : null;
  useEffect(() => {
    if (groupDocId !== null && groupDocId !== state.docId) setState({ ...state, docId: groupDocId });
  }, [groupDocId, state, setState]);

  return {
    document: findDocument(state.docId),
    docId: state.docId,
    line,
    linked: group !== null,
    setLine(next) {
      if (group) tab.driveLinkGroup({ line: next });
      else tab.setState({ ...state, line: next });
    },
    setDocument(docId) {
      if (group) {
        // The group turns to the other document as one: its scope, its cursor and every member.
        tab.rescopeLinkGroup({
          scope: scopeOf(docId),
          shared: { line: 0 },
          memberState: (member) => ({ ...(isDocumentState(member.state) ? member.state : EMPTY_DOCUMENT_STATE), docId, line: 0 }),
        });
      } else {
        tab.setState({ kind: 'document', docId, line: 0 });
      }
    },
  };
}
