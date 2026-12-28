/**
 * Where a floating window stands: the arithmetic of a window over the page that is moved and resized by
 * hand and never leaves the viewport. Plain numbers in, plain numbers out (`test/floating.test.ts`);
 * `floatWindow` gives them their element.
 */

/** A size in CSS pixels. */
export interface FloatSize {
  readonly width: number;
  readonly height: number;
}

/** The rectangle a floating window is drawn in: its corner in the viewport, and its size. */
export interface FloatRect extends FloatSize {
  readonly x: number;
  readonly y: number;
}

/**
 * Where a person left a floating window, for a program to keep: its corner, and its size once it was
 * resized. A width or a height of `null` is as large as what the window holds.
 */
export interface FloatPlace {
  readonly x: number;
  readonly y: number;
  readonly width: number | null;
  readonly height: number | null;
}

/** The smallest size a floating window is resized to, unless a program gives another. */
export const FLOAT_MIN_SIZE: FloatSize = { width: 320, height: 240 };

/** The four edges and four corners a floating window is resized from, by compass point. */
export const FLOAT_EDGES = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
/** One edge or corner of a floating window. */
export type FloatEdge = (typeof FLOAT_EDGES)[number];

function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), Math.max(low, high));
}

/** The window brought back into the viewport: no larger than it, and moved in from over an edge. */
export function keepFloatInside(rect: FloatRect, viewport: FloatSize): FloatRect {
  const width = Math.min(rect.width, viewport.width);
  const height = Math.min(rect.height, viewport.height);
  return { x: clamp(rect.x, 0, viewport.width - width), y: clamp(rect.y, 0, viewport.height - height), width, height };
}

/** The window moved by (dx, dy) from where the movement began, kept inside the viewport. */
export function moveFloat(start: FloatRect, dx: number, dy: number, viewport: FloatSize): FloatRect {
  return keepFloatInside({ ...start, x: start.x + dx, y: start.y + dy }, viewport);
}

/**
 * The window resized by one of its edges or corners, by (dx, dy) from where that began. The opposite edge
 * stays; the edge that moves stops at the viewport's and at the least size, which for a window that
 * began smaller is the size it began with.
 */
export function resizeFloat(start: FloatRect, edge: FloatEdge, dx: number, dy: number, viewport: FloatSize, min: FloatSize = FLOAT_MIN_SIZE): FloatRect {
  let { x, y, width, height } = start;
  const least = { width: Math.min(min.width, start.width), height: Math.min(min.height, start.height) };
  if (edge.includes('e')) {
    width = clamp(start.width + dx, least.width, viewport.width - start.x);
  } else if (edge.includes('w')) {
    width = clamp(start.width - dx, least.width, start.x + start.width);
    x = start.x + start.width - width;
  }
  if (edge.includes('s')) {
    height = clamp(start.height + dy, least.height, viewport.height - start.y);
  } else if (edge.startsWith('n')) {
    height = clamp(start.height - dy, least.height, start.y + start.height);
    y = start.y + start.height - height;
  }
  return keepFloatInside({ x, y, width, height }, viewport);
}

/** Whether a value read from a store is a `FloatPlace`. */
export function isFloatPlace(value: unknown): value is FloatPlace {
  if (typeof value !== 'object' || value === null) return false;
  const { x, y, width, height } = value as Record<string, unknown>;
  const size = (one: unknown) => one === null || (Number.isFinite(one) && (one as number) > 0);
  return Number.isFinite(x) && Number.isFinite(y) && size(width) && size(height);
}
