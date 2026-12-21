import { useState, type DragEvent as ReactDragEvent, type ReactNode } from 'react';

import type { LinkGroup, TabRecord } from '../core/session.ts';
import { tabTitle } from '../core/tabTitle.ts';
import { DEFAULT_LABELS, type DotabLabels } from '../locales/labels.ts';
import { DEFAULT_DRAG_SCOPE, dragTypes } from './context.tsx';
import { paletteSlot, tabGlyph, tabNameOf, type TabTypeDefinition } from './types.ts';

/**
 * A dragged tab as its payload carries it: the window it left and its id. `null` for a payload
 * of another kind, or of another desk (whose type differs, so nothing is read).
 */
export function readTabDrag(
  dataTransfer: Pick<DataTransfer, 'getData'>,
  type: string,
): { readonly tabId: string; readonly fromWindowId: string } | null {
  const raw = dataTransfer.getData(type);
  if (!raw) return null;
  try {
    const payload: unknown = JSON.parse(raw);
    if (!Array.isArray(payload) || payload.length !== 2) return null;
    const [fromWindowId, tabId] = payload as readonly unknown[];
    return typeof fromWindowId === 'string' && typeof tabId === 'string' ? { fromWindowId, tabId } : null;
  } catch {
    return null;
  }
}

/** A dragged tab's payload: the window it leaves and its id, as JSON, so an id may hold any character. */
export function tabDragPayload(fromWindowId: string, tabId: string): string {
  return JSON.stringify([fromWindowId, tabId]);
}

/**
 * What a tab strip takes: its window's tab ids, the records and groups to draw them from, and a
 * callback for each thing a person does to a tab.
 */
export interface TabStripProps {
  readonly windowId: string;
  readonly tabIds: readonly string[];
  readonly activeTabId: string | null;
  /** All open tab records: the strip resolves its own ids against them. */
  readonly tabs: readonly TabRecord[];
  readonly linkGroups: readonly LinkGroup[];
  /** The registry's definition of a type id, for a tab's title and glyph. */
  readonly typeOf: (typeId: string) => TabTypeDefinition | undefined;
  readonly onFocusTab: (tabId: string) => void;
  readonly onCloseTab: (tabId: string) => void;
  /** A tab dropped at `index` in this strip: a reorder when it came from this window, a move otherwise. */
  readonly onDropTab: (tabId: string, fromWindowId: string, index: number) => void;
  /** The trailing "+": the launcher widget, handed in so this strip stays free of session logic. */
  readonly launcher?: ReactNode;
  readonly labels?: DotabLabels;
  readonly dragScope?: string;
}

/**
 * One window's tab strip: a button per tab carrying the type glyph, the link-group colour badge
 * and a close control, HTML5 drag-and-drop to reorder within the strip and to move between
 * windows, the trailing launcher slot, and overflow scrolling (CSS `overflow-x`). Presentation
 * only: every mutation is a callback the session hook hands down; the only local state is the
 * drop-target highlight, which is drag presentation, not session state.
 */
export function TabStrip(props: TabStripProps) {
  const labels = props.labels ?? DEFAULT_LABELS;
  const dragType = dragTypes(props.dragScope ?? DEFAULT_DRAG_SCOPE).tab;
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  function handleDragStart(event: ReactDragEvent, tabId: string) {
    event.dataTransfer.setData(dragType, tabDragPayload(props.windowId, tabId));
    event.dataTransfer.effectAllowed = 'move';
  }

  function handleDragOver(event: ReactDragEvent, index: number) {
    if (!event.dataTransfer.types.includes(dragType)) return;
    event.preventDefault();
    event.stopPropagation();
    setDropIndex(index);
  }

  function handleDrop(event: ReactDragEvent, index: number) {
    setDropIndex(null);
    const payload = readTabDrag(event.dataTransfer, dragType);
    if (!payload) return;
    event.preventDefault();
    event.stopPropagation();
    props.onDropTab(payload.tabId, payload.fromWindowId, index);
  }

  return (
    <div
      className="dotab-tab-strip"
      role="tablist"
      onDragOver={(event) => handleDragOver(event, props.tabIds.length)}
      onDrop={(event) => handleDrop(event, props.tabIds.length)}
      onDragLeave={() => setDropIndex(null)}
    >
      {props.tabIds.map((tabId, index) => {
        const tab = props.tabs.find((record) => record.id === tabId);
        // A strip id without a record means the tree and the tab list disagree; render nothing
        // for it rather than crash the window.
        if (!tab) return null;
        const definition = props.typeOf(tab.typeId);
        const group = props.linkGroups.find((candidate) => candidate.members.includes(tabId)) ?? null;
        const typeTitle = definition ? definition.title : tab.typeId;
        const title = tabTitle(tab, typeTitle, tabNameOf(definition, tab));
        const active = tabId === props.activeTabId;
        const glyph = tabGlyph(definition);
        return (
          <div
            key={tabId}
            role="tab"
            aria-selected={active}
            data-tab-id={tabId}
            className={[
              'dotab-tab-strip__tab',
              active ? 'dotab-tab-strip__tab--active' : '',
              dropIndex === index ? 'dotab-tab-strip__tab--drop-target' : '',
            ].filter(Boolean).join(' ')}
            draggable
            onDragStart={(event) => handleDragStart(event, tabId)}
            onDragOver={(event) => handleDragOver(event, index)}
            onDrop={(event) => handleDrop(event, index)}
          >
            <button
              type="button"
              className="dotab-tab-strip__select"
              // A tab named after what it shows says its kind, and the whole name, on hover.
              title={title.named ? `${typeTitle}: ${title.text}` : undefined}
              onClick={() => props.onFocusTab(tabId)}
            >
              {glyph !== '' && <span className="dotab-tab-strip__glyph" aria-hidden="true">{glyph}</span>}
              {/* The text again as an attribute: the sheet keeps the room of its weightier form with it. */}
              <span className={`dotab-tab-strip__title${title.named ? ' dotab-tab-strip__title--name' : ''}`} data-text={title.text}>
                {title.text}
              </span>
              {group && (
                <span
                  className={`dotab-link-badge dotab-link-badge--${paletteSlot(group.paletteIndex)}`}
                  title={group.name}
                  aria-label={group.name}
                />
              )}
            </button>
            <button
              type="button"
              className="dotab-tab-strip__close"
              aria-label={labels.closeTab}
              title={labels.closeTab}
              onClick={(event) => {
                event.stopPropagation();
                props.onCloseTab(tabId);
              }}
            >
              ×
            </button>
          </div>
        );
      })}
      {props.launcher}
    </div>
  );
}
