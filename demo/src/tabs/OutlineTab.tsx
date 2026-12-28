import { OwnSelect, TabLinkGroupControl } from 'dotab';

import { DOCUMENTS, headingsOf } from '../data.ts';
import { scopeOf, useDocumentCursor } from './documentTab.ts';

/**
 * The headings of a document. Linked with a viewer, it shows which section the viewer's cursor
 * is in, and a click on a heading sends every linked viewer there: the same shared cursor,
 * driven from another kind of tab.
 */
export default function OutlineTab() {
  const cursor = useDocumentCursor();
  const headings = cursor.document ? headingsOf(cursor.document) : [];
  const current = headings.findLast((heading) => heading.line <= cursor.line) ?? null;

  return (
    <div className="demo-document">
      <div className="demo-toolbar">
        <label className="dotab-field dotab-field--inline">
          <span className="dotab-field__label">Document</span>
          <OwnSelect
            value={cursor.docId ?? ''}
            onChange={(event) => cursor.setDocument(event.target.value || null)}
            data-testid="outline-document"
          >
            <option value="">Choose a document</option>
            {DOCUMENTS.map((document) => (
              <option key={document.id} value={document.id}>{document.name}</option>
            ))}
          </OwnSelect>
        </label>
        {cursor.document && <TabLinkGroupControl scope={scopeOf(cursor.docId)} shared={() => ({ line: cursor.line })} />}
      </div>
      {cursor.document ? (
        <ol className="demo-outline" data-testid="outline-headings">
          {headings.map((heading) => (
            <li key={heading.line}>
              <button
                type="button"
                data-line={heading.line}
                className={`demo-outline__heading${heading === current ? ' demo-outline__heading--current' : ''}`}
                onClick={() => cursor.setLine(heading.line)}
              >
                {heading.text}
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="demo-empty">Choose a document to outline.</p>
      )}
    </div>
  );
}
