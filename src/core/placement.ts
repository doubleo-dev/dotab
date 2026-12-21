/**
 * Where a menu stands: the arithmetic of keeping a menu opened from a button, or at the pointer,
 * inside the viewport. Plain numbers in, plain numbers out, so it is tested under `node --test`
 * and every menu of the desk (the launcher, a tab's, a window's, the list of a window's tabs)
 * opens the same way.
 */

/** A rectangle of the viewport in CSS pixels, as `getBoundingClientRect()` gives one. */
export interface PlacementRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Where a menu stands: its top-left corner in the viewport, and the most height it may take before it scrolls. */
export interface MenuPlacement {
  readonly left: number;
  readonly top: number;
  readonly maxHeight: number;
}

/**
 * The place of a menu of `size` opened from `anchor` (a button's rectangle, or a point given as a
 * rectangle of no size) in a viewport of `viewport`, keeping `margin` pixels clear of its edges.
 *
 * Below the anchor and from its left edge when there is room. Towards the side that has room
 * otherwise: its right edge on the anchor's right edge when it would run past the right of the
 * viewport, above the anchor when it would run past the bottom and fits above. A menu taller than
 * the room on both sides takes the side with more and scrolls within `maxHeight`; one wider than
 * the viewport starts at its left margin. It never stands past an edge.
 */
export function placeMenu(
  anchor: PlacementRect,
  size: { readonly width: number; readonly height: number },
  viewport: { readonly width: number; readonly height: number },
  margin = 4,
): MenuPlacement {
  const rightmost = viewport.width - margin - size.width;
  let left = anchor.left;
  if (left > rightmost) left = anchor.right - size.width;
  left = Math.max(margin, Math.min(left, rightmost));

  const below = viewport.height - margin - anchor.bottom;
  const above = anchor.top - margin;
  if (size.height <= below) return { left, top: anchor.bottom, maxHeight: below };
  if (size.height <= above) return { left, top: anchor.top - size.height, maxHeight: above };
  if (below >= above) return { left, top: anchor.bottom, maxHeight: Math.max(below, 0) };
  return { left, top: margin, maxHeight: Math.max(above, 0) };
}
