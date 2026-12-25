/**
 * Where a dragged tab lands on a window's body: the drag-a-tab-to-an-edge gesture that splits a
 * window. Pure geometry with no dependency (no React, no DOM), tested directly under
 * `node --test` like the rest of the core: the component measures its body and hands the numbers
 * here; the desk maps the answer onto the session operations.
 */

import type { SplitDirection, SplitPlacement } from './windowTree.ts';

/** Where on a window's body a dragged tab is: one of its four edges, or its middle. */
export type DropZone = 'left' | 'right' | 'top' | 'bottom' | 'centre';

/** The fraction of the body's width or height, from each edge, that reads as that edge. */
export const DROP_EDGE_FRACTION = 0.25;

/**
 * The zone under a point `(x, y)` inside a `width` × `height` body: the nearest edge when the
 * point lies within that edge's band, else the centre — a plain move into the window's strip.
 * A degenerate (zero-sized) body is all centre.
 */
export function dropZoneAt(x: number, y: number, width: number, height: number): DropZone {
  if (!(width > 0) || !(height > 0)) return 'centre';
  const distances: readonly (readonly [DropZone, number])[] = [
    ['left', x / width],
    ['right', 1 - x / width],
    ['top', y / height],
    ['bottom', 1 - y / height],
  ];
  let nearest = distances[0]!;
  for (const candidate of distances) if (candidate[1] < nearest[1]) nearest = candidate;
  return nearest[1] <= DROP_EDGE_FRACTION ? nearest[0] : 'centre';
}

/**
 * The zone a window's body offers under a point. The collapsed strip, which stands for every
 * window at once and shows none of them, offers the centre everywhere: a tab dropped on its body
 * goes to the strip, and no edge makes a window nobody would see until the viewport is widened. A
 * stacked desk divides downwards alone: its left edge offers the upper half and its right edge the
 * lower one, which is where the tab then stands.
 */
export function offeredDropZone(zone: DropZone, collapsed: boolean, stacked = false): DropZone {
  if (collapsed) return 'centre';
  if (stacked && zone === 'left') return 'top';
  if (stacked && zone === 'right') return 'bottom';
  return zone;
}

/**
 * The split an edge zone asks for; `null` for the centre, which is a move, not a split. A stacked
 * desk's halves are kept as a division across (the upper half the left one), which it draws down and
 * a wide desk side by side.
 */
export function splitForZone(zone: DropZone, stacked = false): { readonly direction: SplitDirection; readonly placement: SplitPlacement } | null {
  if (stacked && zone === 'top') return { direction: 'row', placement: 'before' };
  if (stacked && zone === 'bottom') return { direction: 'row', placement: 'after' };
  switch (zone) {
    case 'left':
      return { direction: 'row', placement: 'before' };
    case 'right':
      return { direction: 'row', placement: 'after' };
    case 'top':
      return { direction: 'column', placement: 'before' };
    case 'bottom':
      return { direction: 'column', placement: 'after' };
    case 'centre':
      return null;
  }
}
