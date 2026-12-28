import { useEffect, useRef } from 'react';

import { OwnSelect, TabLinkGroupControl, useLinkedState, useTab, useTabVisible } from 'dotab';

import { DOCUMENTS } from '../data.ts';
import { scopeOf, useDocumentCursor } from './documentTab.ts';

/**
 * A document, line by line. Two of these over one document, linked, are the simplest pair of
 * tabs that move together: a click in one moves the cursor of both (the group's shared state,
 * which survives a reload), and scrolling one scrolls the other at once (`useLinkedState`, which
 * lasts as long as the page).
 */
export default function ViewerTab() {
  const tab = useTab();
  const cursor = useDocumentCursor();
  const visible = useTabVisible();
  const scroller = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop, linked] = useLinkedState('scrollTop', 0);

  // Follow the group's scroll, and take it up again on coming back into view: a hidden pane has
  // no size, so nothing set on it while it was hidden took effect.
  useEffect(() => {
    const element = scroller.current;
    if (!element || !linked || !visible) return;
    if (Math.abs(element.scrollTop - scrollTop) > 1) element.scrollTop = scrollTop;
  }, [scrollTop, linked, visible]);

  // A cursor moved from elsewhere (the outline, the other viewer) is brought into view: once per
  // move, and for a move made while this tab was hidden, when it is next shown. Coming back to a
  // tab whose cursor did not move leaves its place alone.
  const { line } = cursor;
  const shown = useRef<string | null>(null);
  useEffect(() => {
    const place = `${cursor.docId}:${line}`;
    if (!visible || shown.current === place) return;
    shown.current = place;
    scroller.current?.querySelector(`[data-line="${line}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [line, visible, cursor.docId]);

  return (
    <div className="demo-document">
      <div className="demo-toolbar">
        <label className="dotab-field dotab-field--inline">
          <span className="dotab-field__label">Document</span>
          <OwnSelect
            value={cursor.docId ?? ''}
            onChange={(event) => cursor.setDocument(event.target.value || null)}
            data-testid="viewer-document"
          >
            <option value="">Choose a document</option>
            {DOCUMENTS.map((document) => (
              <option key={document.id} value={document.id}>{document.name}</option>
            ))}
          </OwnSelect>
        </label>
        {cursor.document && <TabLinkGroupControl scope={scopeOf(cursor.docId)} shared={() => ({ line })} />}
        {cursor.document && (
          <button
            type="button"
            className="dotab-button dotab-button--small"
            onClick={() => tab.openBeside({ typeId: 'outline', state: { kind: 'document', docId: cursor.docId, line } })}
          >
            Outline beside
          </button>
        )}
        <span className="dotab-badge" data-testid="viewer-line">line {line + 1}</span>
      </div>
      {cursor.document ? (
        <div
          ref={scroller}
          className="demo-document__lines"
          data-testid="viewer-lines"
          // Kept whether linked or not: a tab that makes or joins a group gives it the place it is at.
          onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        >
          {cursor.document.lines.map((text, index) => (
            <button
              key={index}
              type="button"
              data-line={index}
              className={`demo-document__line${index === line ? ' demo-document__line--cursor' : ''}${text.startsWith('# ') ? ' demo-document__line--heading' : ''}`}
              onClick={() => cursor.setLine(index)}
            >
              <span className="demo-document__number">{index + 1}</span>
              {text}
            </button>
          ))}
        </div>
      ) : (
        <p className="demo-empty">Choose a document to read.</p>
      )}
    </div>
  );
}
