import {
  useEffect,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';

import type { LayoutRect, SplitSlot, WindowLayout, WindowLeaf } from '../core/windowTree.ts';
import { DEFAULT_DRAG_SCOPE, dragTypes } from './context.tsx';

/**
 * Renders the window tree FLAT: one positioned plane holding one absolutely positioned slot per
 * window, keyed by the window's id, and one divider per split, keyed by the split's id, each
 * placed from the pure layout (`layoutWindowTree`) the desk hands in. The window chrome itself
 * (`DeskWindow`) is whatever `renderWindow` returns, and the tab bodies are a separate flat layer
 * the desk passes as `children`, so they share the plane's coordinates.
 *
 * Flat, not recursive, because React remounts an element whose position in the tree changes: with
 * the windows nested inside the split that holds them, splitting a window, closing its sibling or
 * moving its last tab away would move every window below that point and reset every tab in it.
 * In one keyed list a window keeps its element however the tree around it is rebuilt; only its
 * rectangle changes. There is no floating-window layer: every window is a slot of the tree.
 *
 * A divider is a focusable `separator`, as the WAI-ARIA window splitter pattern has it: it says
 * which way it runs and where it stands (its ratio as a percentage, between the tree's limits of
 * 10 and 90), is named after the window before it, and moves by the arrow keys along its own axis
 * (Left and Right for one between windows side by side, Up and Down otherwise), a twentieth of its
 * split at a press, Home and End to its limits.
 *
 * Presentation only: this file imports only TYPES from the model. Every mutation, the divider's
 * resize included, goes through a callback the session hook hands down.
 */
export interface WindowPlaneProps {
  readonly layout: WindowLayout;
  readonly renderWindow: (window: WindowLeaf) => ReactNode;
  readonly onResize: (splitId: string, ratio: number) => void;
  /** The scope of this desk's drags (`DotabEnvironment.dragScope`). */
  readonly dragScope?: string;
  /** The tab-body layer, rendered on the same plane above the windows. */
  readonly children?: ReactNode;
  /** A divider's name for a screen reader: the size of the window before it. */
  readonly dividerName?: (split: SplitSlot) => string;
}

/** Fractions within this of the plane's edge ARE the plane's edge (the layout is floating point). */
const EDGE_EPSILON = 1e-6;

const HALF_GAP = 'var(--dotab-divider-thickness) / 2';

function percent(fraction: number): string {
  return `${fraction * 100}%`;
}

/**
 * The CSS box of a rectangle of the plane. The fractions become percentages, and every side
 * that borders another window rather than the plane's own edge gives up half the divider's
 * thickness, so the divider fills the gap between two windows exactly. `topOffset` (a CSS
 * length) pushes the top edge down: the tab-body layer starts below the window header.
 */
export function planeRectStyle(rect: LayoutRect, topOffset = '0px'): CSSProperties {
  const left = rect.left > EDGE_EPSILON ? HALF_GAP : '0px';
  const right = rect.left + rect.width < 1 - EDGE_EPSILON ? HALF_GAP : '0px';
  const top = rect.top > EDGE_EPSILON ? HALF_GAP : '0px';
  const bottom = rect.top + rect.height < 1 - EDGE_EPSILON ? HALF_GAP : '0px';
  return {
    left: `calc(${percent(rect.left)} + ${left})`,
    top: `calc(${percent(rect.top)} + ${top} + ${topOffset})`,
    width: `calc(${percent(rect.width)} - ${left} - ${right})`,
    height: `calc(${percent(rect.height)} - ${top} - ${bottom} - ${topOffset})`,
  };
}

/** A split's divider: the full extent of the split across, the divider's thickness along, centred on the boundary. */
function dividerStyle(split: SplitSlot): CSSProperties {
  const extent = planeRectStyle(split.rect);
  if (split.direction === 'row') {
    const boundary = split.rect.left + split.rect.width * split.ratio;
    return { ...extent, left: `calc(${percent(boundary)} - ${HALF_GAP})`, width: 'var(--dotab-divider-thickness)' };
  }
  const boundary = split.rect.top + split.rect.height * split.ratio;
  return { ...extent, top: `calc(${percent(boundary)} - ${HALF_GAP})`, height: 'var(--dotab-divider-thickness)' };
}

/**
 * True while a tab or a whole window of this desk is being dragged. The tab bodies sit above the
 * window chrome, so during such a drag they must let the pointer through to the window body
 * beneath, whose handlers light the drop zones and take the drop. The drag is recognised by its
 * payload type, so a surface's own drag-and-drop inside a tab body is untouched. `dragstart` is
 * read after the source has set its payload (bubble phase); the end is read in the capture phase,
 * because the drop targets stop propagation and a moved tab's source element may be gone
 * before its `dragend`.
 */
function useDeskDragInProgress(dragScope: string): boolean {
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    const types = dragTypes(dragScope);
    function onDragStart(event: DragEvent) {
      const offered = event.dataTransfer?.types ?? [];
      if (offered.includes(types.tab) || offered.includes(types.window)) setDragging(true);
    }
    function onDragFinish() {
      setDragging(false);
    }
    document.addEventListener('dragstart', onDragStart);
    document.addEventListener('dragend', onDragFinish, true);
    document.addEventListener('drop', onDragFinish, true);
    return () => {
      document.removeEventListener('dragstart', onDragStart);
      document.removeEventListener('dragend', onDragFinish, true);
      document.removeEventListener('drop', onDragFinish, true);
    };
  }, [dragScope]);
  return dragging;
}

/** The plane the windows, their dividers and the tab bodies are placed on. */
export function WindowPlane({ layout, renderWindow, onResize, dragScope = DEFAULT_DRAG_SCOPE, children, dividerName }: WindowPlaneProps) {
  const dragging = useDeskDragInProgress(dragScope);
  return (
    <div className={`dotab-plane${dragging ? ' dotab-plane--dragging' : ''}`}>
      {layout.windows.map(({ window, rect }) => (
        <div key={window.id} className="dotab-plane__window" style={planeRectStyle(rect)}>
          {renderWindow(window)}
        </div>
      ))}
      {layout.splits.map((split) => (
        <Divider key={split.id} split={split} name={dividerName?.(split)} onResize={(ratio) => onResize(split.id, ratio)} />
      ))}
      {children}
    </div>
  );
}

/** How far a press of an arrow key moves a divider: a twentieth of its split. */
const DIVIDER_STEP = 0.05;
/** The limits the tree keeps a split's ratio within (`resizeSplit`). */
const DIVIDER_MIN = 0.1;
const DIVIDER_MAX = 0.9;

function Divider({ split, name, onResize }: { readonly split: SplitSlot; readonly name?: string; readonly onResize: (ratio: number) => void }) {
  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const [back, on] = split.direction === 'row' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
    let ratio: number;
    if (event.key === back) ratio = split.ratio - DIVIDER_STEP;
    else if (event.key === on) ratio = split.ratio + DIVIDER_STEP;
    else if (event.key === 'Home') ratio = DIVIDER_MIN;
    else if (event.key === 'End') ratio = DIVIDER_MAX;
    else return;
    event.preventDefault();
    onResize(Math.min(DIVIDER_MAX, Math.max(DIVIDER_MIN, ratio)));
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const divider = event.currentTarget;
    // The divider is a direct child of the plane: the split's own box in pixels is the plane's
    // bounding box scaled by the split's fractional rectangle.
    const parent = divider.parentElement;
    if (!parent) return;
    const plane: HTMLElement = parent;
    const { direction, rect } = split;
    divider.setPointerCapture(event.pointerId);

    function handleMove(moveEvent: PointerEvent) {
      const bounds = plane.getBoundingClientRect();
      const ratio = direction === 'row'
        ? (moveEvent.clientX - (bounds.left + rect.left * bounds.width)) / (rect.width * bounds.width)
        : (moveEvent.clientY - (bounds.top + rect.top * bounds.height)) / (rect.height * bounds.height);
      // A plane with no size (hidden, or not laid out yet) gives no ratio to act on.
      if (Number.isFinite(ratio)) onResize(ratio);
    }
    function handleUp() {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    }
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  }

  return (
    <div
      className={`dotab-divider dotab-divider--${split.direction}`}
      style={dividerStyle(split)}
      onPointerDown={handlePointerDown}
      onKeyDown={handleKeyDown}
      role="separator"
      tabIndex={0}
      aria-orientation={split.direction === 'row' ? 'vertical' : 'horizontal'}
      aria-valuenow={Math.round(split.ratio * 100)}
      aria-valuemin={DIVIDER_MIN * 100}
      aria-valuemax={DIVIDER_MAX * 100}
      aria-label={name}
    />
  );
}
