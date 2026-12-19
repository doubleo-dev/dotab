import { useEffect, useRef } from 'react';

import { useTab } from 'dotab';

/** What the Notes tab keeps: its text, which comes back with the tab after a reload. */
export interface NotesState {
  readonly kind: 'notes';
  readonly text: string;
}

export function isNotesState(value: unknown): value is NotesState {
  if (typeof value !== 'object' || value === null) return false;
  const state = value as Partial<NotesState>;
  return state.kind === 'notes' && typeof state.text === 'string';
}

/**
 * One tab of its kind: opening Notes again from any launcher brings this tab forward instead of
 * making a second. Its text is the tab's state, so a reload keeps it.
 */
export default function NotesTab() {
  const tab = useTab<NotesState>();
  const text = isNotesState(tab.tab.state) ? tab.tab.state.text : '';
  // How often this surface has rendered. A divider dragged, a tab opened elsewhere or a window
  // swapped renders no surface again; a change of this tab's own state does.
  const renders = useRef(0);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    renders.current += 1;
    if (root.current) root.current.dataset.renders = String(renders.current);
  });
  return (
    <div className="dotab-page dotab-page--full-width demo-notes" data-testid="notes" ref={root}>
      <label className="dotab-field dotab-field--inline">
        <span className="dotab-field__label">This tab's title</span>
        <input
          value={tab.tab.title ?? ''}
          placeholder={tab.type?.title}
          onChange={(event) => tab.setTitle(event.target.value === '' ? null : event.target.value)}
          data-testid="notes-title"
        />
      </label>
      <label className="dotab-field demo-notes__field">
        <span className="dotab-field__label">Notes, kept with the desk</span>
        <textarea
          value={text}
          onChange={(event) => tab.setState({ kind: 'notes', text: event.target.value })}
          data-testid="notes-text"
        />
      </label>
    </div>
  );
}
