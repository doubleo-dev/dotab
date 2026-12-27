import { useEffect, useLayoutEffect, useRef, useState, type DragEvent as ReactDragEvent, type ReactNode } from 'react';

import { dropZoneAt, offeredDropZone, type DropZone } from '../core/dropZone.ts';
import type { LinkGroup, TabRecord } from '../core/session.ts';
import type { SplitDirection, WindowLeaf } from '../core/windowTree.ts';
import { DEFAULT_EXTRA_LABELS, DEFAULT_LABELS, formatLabel, type DotabExtraLabels, type DotabLabels } from '../locales/labels.ts';
import { DEFAULT_DRAG_SCOPE, dragTypes } from './context.tsx';
import { DeskMenu, type DeskMenuItem } from './DeskMenu.tsx';
import { TabStrip, readTabDrag } from './TabStrip.tsx';
import type { TabTypeDefinition } from './types.ts';

const DROP_ZONE_LABELS: Readonly<Record<DropZone, keyof DotabLabels>> = {
  left: 'dropLeft',
  right: 'dropRight',
  top: 'dropTop',
  bottom: 'dropBottom',
  centre: 'dropCentre',
};

/**
 * What one window takes: its leaf of the tree, the tab records and groups to draw its strip from,
 * and a callback for everything a person does to it.
 */
export interface DeskWindowProps {
  readonly window: WindowLeaf;
  readonly tabs: readonly TabRecord[];
  readonly linkGroups: readonly LinkGroup[];
  /** The registry's definition of a type id, for a tab's title and glyph. */
  readonly typeOf: (typeId: string) => TabTypeDefinition | undefined;
  /** The session's focused tab: the window carrying it renders as the focused window. */
  readonly focusedTabId: string | null;
  readonly onFocusTab: (tabId: string) => void;
  readonly onCloseTab: (tabId: string) => void;
  readonly onDropTab: (tabId: string, fromWindowId: string, index: number) => void;
  /**
   * A tab dropped on this window's BODY: an edge zone splits the window with the tab in the new
   * half, the centre moves the tab into this strip.
   */
  readonly onDropTabZone: (tabId: string, fromWindowId: string, zone: DropZone) => void;
  readonly onSplit: (direction: SplitDirection) => void;
  readonly onCloseWindow: () => void;
  /**
   * This is the one strip of the collapsed projection (a narrow viewport): it stands for every
   * window at once and shows none of them. It offers no control that acts on a window: Close
   * window would close the tabs that happen to share the window of the tab in front, which the
   * strip gives no way to tell from the others, and a split, by its control or by a drop on an
   * edge, would make a window nobody sees until the viewport is widened. The launcher, each tab's
   * own close button, a tab dragged along the strip and the drag handle stay.
   */
  readonly collapsed?: boolean;
  /**
   * The heading is narrow, by the screen or by a division: its strip draws names alone while the
   * tabs do not fit with their glyphs, and the window's actions stand in its menu (`windowMenu`
   * then holds them), which the drag handle opens. The desk gives a link control in its small form.
   */
  readonly narrow?: boolean;
  /** Every division of the desk is drawn down: the window has one split, kept as a division across. */
  readonly stacked?: boolean;
  /** The window's own actions stand outside its heading, which then holds the handle alone; an empty window, which has no focus, keeps its close button. */
  readonly actionsOutside?: boolean;
  /** See `TabStripProps`: the button that copies the address of the tab in front. */
  readonly hasAddress?: (tabId: string) => boolean;
  readonly onCopyAddress?: (tabId: string) => void;
  readonly copiedTabId?: string | null;
  /** Another window's drag handle dropped onto this window: the two trade places. */
  readonly onSwapWindows: (sourceWindowId: string) => void;
  /** The tab strip's trailing "+" launcher widget. */
  readonly launcher?: ReactNode;
  /** The same launcher rendered inline as the empty-window state. */
  readonly inlineLauncher?: ReactNode;
  /**
   * Reports the header's rendered height whenever it changes (an overflowing tab strip grows a
   * scrollbar and the header with it), so the tab-body layer starts exactly below it.
   */
  readonly onHeaderHeight: (windowId: string, height: number) => void;
  /** The desk's words; the ones added since the first set may be left out (English). */
  readonly labels?: DotabLabels & Partial<DotabExtraLabels>;
  readonly dragScope?: string;
  /** The window's name ("Window 2"), for a screen reader and the menus. */
  readonly name?: string;
  /** The desk's prefix of element ids, which a tab and its body share. */
  readonly idPrefix?: string;
  /** The entries of a tab's menu; without it a tab has none. */
  readonly tabMenu?: (tabId: string) => readonly DeskMenuItem[];
  /**
   * The entries of the window's menu, which its move control opens when it is pressed rather than
   * dragged; without it the control is a drag handle alone.
   */
  readonly windowMenu?: () => readonly DeskMenuItem[];
  /** Asked when Delete closes the window's last tab: the desk puts the keyboard where its focus now is. */
  readonly onKeyboardLeft?: () => void;
  /** A link-group control for the tab in front, drawn in the heading between the strip and the controls. */
  readonly linkControl?: ReactNode;
  /**
   * Keeps the control's place in the heading while the tab in front has none, so that the strip
   * beside it is as wide whichever tab is in front (a narrow heading).
   */
  readonly linkPlace?: boolean;
}

/**
 * One window of the desk: its tab strip, its window controls (split right, split down, close, a
 * drag handle for swapping two windows) and its body area. The tab bodies themselves are NOT
 * rendered here: they live in the desk's flat tab-body layer (`TabBodyLayer`), positioned over
 * this body area, so a tab moved to another window keeps its mounted surface. The body area
 * stays the drop target and holds the empty-window state, which renders the launcher inline, so
 * a fresh window is an invitation rather than a dead end. A tab dragged over the body lights one
 * of five drop zones: left, right, top, bottom (split the window, the tab takes the new half) or
 * the centre (move the tab into this strip); the zone is presentation state, the drop is a
 * callback. Presentation only: every mutation is a callback from the session hook, and the model
 * is imported as types alone.
 *
 * The drag handle, pressed without a drag (or by Enter or Space), opens the window's menu
 * (`windowMenu`): trade places with another window, make the two sides of its split equal, widen,
 * narrow, make taller or shorter by a step. It does without a drag what the handle and the
 * divider do by dragging. In a narrow heading (`narrow`) it is the one control, and the menu holds
 * the window's other actions too: divide it, close it.
 */
export function DeskWindow(props: DeskWindowProps) {
  const labels = { ...DEFAULT_LABELS, ...DEFAULT_EXTRA_LABELS, ...props.labels };
  // Where the window's menu opened, while it is open.
  const [menuAt, setMenuAt] = useState<DOMRect | null>(null);
  const handleRef = useRef<HTMLButtonElement | null>(null);
  // A window menu that stops being offered while it is open (a program closed the other window)
  // closes, and the keyboard it held, or dropped to the page with it, goes to the move control.
  const offered = props.windowMenu !== undefined;
  useEffect(() => {
    if (offered || menuAt === null) return;
    const focus = document.activeElement;
    setMenuAt(null);
    if (focus === null || focus === document.body || focus.closest('.dotab-menu[data-menu="window"]') !== null) handleRef.current?.focus();
  }, [offered, menuAt]);
  const types = dragTypes(props.dragScope ?? DEFAULT_DRAG_SCOPE);
  const [dropZone, setDropZone] = useState<DropZone | null>(null);
  const activeTab =
    props.window.activeTabId !== null
      ? props.tabs.find((record) => record.id === props.window.activeTabId) ?? null
      : null;
  const focused = props.focusedTabId !== null && props.window.tabIds.includes(props.focusedTabId);
  const headerRef = useRef<HTMLElement>(null);
  const windowId = props.window.id;
  const { onHeaderHeight } = props;

  // Measured before paint on mount, then whenever the header resizes, so the bodies laid over
  // this window never start a frame late or under a grown header.
  useLayoutEffect(() => {
    const header = headerRef.current;
    if (header === null) return;
    const report = () => onHeaderHeight(windowId, header.getBoundingClientRect().height);
    report();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(report);
    observer.observe(header);
    return () => observer.disconnect();
  }, [windowId, onHeaderHeight]);

  // A drag abandoned outside the window (Escape, a drop elsewhere) ends with `dragend` on the
  // source, never with a `dragleave` here: clear the lit zone from the document instead.
  useEffect(() => {
    if (dropZone === null) return;
    function onDragEnd() {
      setDropZone(null);
    }
    document.addEventListener('dragend', onDragEnd);
    document.addEventListener('drop', onDragEnd);
    return () => {
      document.removeEventListener('dragend', onDragEnd);
      document.removeEventListener('drop', onDragEnd);
    };
  }, [dropZone]);

  function handleBodyDragOver(event: ReactDragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes(types.tab)) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const zone = offeredDropZone(
      dropZoneAt(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height),
      props.collapsed === true,
      props.stacked === true,
    );
    setDropZone((previous) => (previous === zone ? previous : zone));
  }

  function handleBodyDragLeave(event: ReactDragEvent<HTMLDivElement>) {
    // Leaving for a child of the body is not leaving the body.
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    setDropZone(null);
  }

  function handleBodyDrop(event: ReactDragEvent<HTMLDivElement>) {
    const zone = dropZone;
    setDropZone(null);
    const payload = readTabDrag(event.dataTransfer, types.tab);
    if (!payload || zone === null) return;
    event.preventDefault();
    event.stopPropagation();
    props.onDropTabZone(payload.tabId, payload.fromWindowId, zone);
  }

  function handleDragStart(event: ReactDragEvent) {
    event.dataTransfer.setData(types.window, props.window.id);
    event.dataTransfer.effectAllowed = 'move';
  }

  function handleDragOver(event: ReactDragEvent) {
    if (!event.dataTransfer.types.includes(types.window)) return;
    event.preventDefault();
  }

  function handleDrop(event: ReactDragEvent) {
    const sourceWindowId = event.dataTransfer.getData(types.window);
    if (!sourceWindowId || sourceWindowId === props.window.id) return;
    event.preventDefault();
    props.onSwapWindows(sourceWindowId);
  }

  const linked = props.linkControl !== undefined && props.linkControl !== null && props.linkControl !== false;
  const narrow = props.collapsed !== true && props.narrow === true;
  // The keyboard on a control that goes as the heading takes its other form: it goes on to the one
  // that stands for it. The control is read while it is still there, and found again by its name.
  const controlsRef = useRef<HTMLDivElement | null>(null);
  const linkRef = useRef<HTMLDivElement | null>(null);
  const standsFor = useRef<string | null>(null);
  const holding = typeof document === 'undefined' ? null : document.activeElement;
  const held = holding === null ? null : controlsRef.current?.contains(holding) ? 'control' : linkRef.current?.contains(holding) ? 'link' : null;
  const heldName = held === 'control' ? holding!.getAttribute('aria-label') : null;
  useLayoutEffect(() => {
    const handle = handleRef.current;
    if (held === null || handle === null) return;
    const lost = !holding!.isConnected;
    if (held === 'link') {
      if (lost) (linkRef.current?.querySelector<HTMLElement>('button, select') ?? handle).focus();
      return;
    }
    if (lost) {
      handle.focus();
      standsFor.current = heldName;
    }
    if (narrow || document.activeElement !== handle || standsFor.current === null) return;
    [...controlsRef.current!.querySelectorAll<HTMLElement>('button')].find((button) => button.getAttribute('aria-label') === standsFor.current)?.focus();
    // When the heading takes its other form, and only then: the browser may tell of a narrow screen
    // and of a stacked one in turn, and each takes buttons away or gives them back.
  }, [narrow, props.stacked]);
  const handleName = narrow ? formatLabel(labels.windowMenu, { window: props.name ?? '' }) : labels.moveWindow;
  return (
    <section
      className={`dotab-window${focused ? ' dotab-window--focused' : ''}${narrow ? ' dotab-window--narrow' : ''}`}
      data-window-id={props.window.id}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <header className="dotab-window__header" ref={headerRef}>
        <TabStrip
          narrow={props.collapsed === true || narrow}
          windowId={props.window.id}
          tabIds={props.window.tabIds}
          activeTabId={props.window.activeTabId}
          tabs={props.tabs}
          linkGroups={props.linkGroups}
          typeOf={props.typeOf}
          onFocusTab={props.onFocusTab}
          onCloseTab={props.onCloseTab}
          onDropTab={props.onDropTab}
          launcher={props.launcher}
          labels={labels}
          dragScope={props.dragScope}
          windowName={props.name}
          idPrefix={props.idPrefix}
          tabMenu={props.tabMenu}
          hasAddress={props.hasAddress}
          onCopyAddress={props.onCopyAddress}
          copiedTabId={props.copiedTabId}
          onKeyboardLeft={props.onKeyboardLeft}
        />
        {/* The place alone is empty: nothing there to press, and nothing for a screen reader to say. */}
        {(linked || props.linkPlace) && (
          <div ref={linkRef} className={`dotab-window__link${props.collapsed || narrow ? ' dotab-window__link--compact' : ''}${linked ? '' : ' dotab-window__link--empty'}`}>
            {props.linkControl}
          </div>
        )}
        <div className="dotab-window__controls" ref={controlsRef}>
          <button
            ref={handleRef}
            type="button"
            className="dotab-window__control dotab-window__drag-handle"
            draggable
            onDragStart={handleDragStart}
            onBlur={() => { standsFor.current = null; }}
            onClick={(event) => {
              if (props.windowMenu === undefined) return;
              setMenuAt(menuAt === null ? event.currentTarget.getBoundingClientRect() : null);
            }}
            aria-haspopup={props.windowMenu === undefined ? undefined : 'menu'}
            aria-expanded={props.windowMenu === undefined ? undefined : menuAt !== null}
            title={handleName}
            aria-label={handleName}
          >
            ⠿
          </button>
          {menuAt !== null && props.windowMenu !== undefined && (
            <DeskMenu
              kind="window"
              label={formatLabel(labels.windowMenu, { window: props.name ?? '' })}
              anchor={menuAt}
              opener={handleRef.current}
              items={props.windowMenu()}
              onClose={(restoreFocus) => {
                setMenuAt(null);
                if (restoreFocus) handleRef.current?.focus();
              }}
            />
          )}
          {props.actionsOutside === true && props.window.activeTabId === null && (
            <button type="button" className="dotab-window__control" onClick={props.onCloseWindow} title={labels.closeWindow} aria-label={labels.closeWindow}>
              ×
            </button>
          )}
          {props.collapsed !== true && !narrow && props.actionsOutside !== true && (
            <>
              {props.stacked !== true && (
                <button
                  type="button"
                  className="dotab-window__control"
                  onClick={() => props.onSplit('row')}
                  title={labels.splitRight}
                  aria-label={labels.splitRight}
                >
                  ◫
                </button>
              )}
              <button
                type="button"
                className="dotab-window__control"
                onClick={() => props.onSplit(props.stacked === true ? 'row' : 'column')}
                title={props.stacked === true ? labels.splitWindow : labels.splitDown}
                aria-label={props.stacked === true ? labels.splitWindow : labels.splitDown}
              >
                ⬓
              </button>
              <button
                type="button"
                className="dotab-window__control"
                onClick={props.onCloseWindow}
                title={labels.closeWindow}
                aria-label={labels.closeWindow}
              >
                ×
              </button>
            </>
          )}
        </div>
      </header>

      <div
        className="dotab-window__body"
        onDragOver={handleBodyDragOver}
        onDragLeave={handleBodyDragLeave}
        onDrop={handleBodyDrop}
      >
        {dropZone !== null && (
          <div className={`dotab-window__drop-zone dotab-window__drop-zone--${dropZone}`} aria-hidden="true">
            <span className="dotab-window__drop-zone-label">{labels[DROP_ZONE_LABELS[dropZone]]}</span>
          </div>
        )}
        {/* The tab bodies are laid over this area by the desk's flat tab-body layer. */}
        {activeTab === null && (
          <div className="dotab-window__empty">
            {props.inlineLauncher ?? <p className="dotab-window__empty-hint">{labels.emptyWindow}</p>}
          </div>
        )}
      </div>
    </section>
  );
}
