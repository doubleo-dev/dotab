/**
 * `placeMenu`: a menu opens below its anchor and from its left edge when there is room, towards
 * the side that has room otherwise, and never stands past an edge of the viewport.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { placeMenu } from '../src/core/placement.ts';

const VIEWPORT = { width: 1000, height: 800 };
const button = (left: number, top: number, width = 30, height = 24) => ({ left, top, right: left + width, bottom: top + height });

describe('placeMenu', () => {
  test('with room, the menu opens under the anchor, from its left edge', () => {
    assert.deepEqual(placeMenu(button(100, 50), { width: 240, height: 300 }, VIEWPORT), { left: 100, top: 74, maxHeight: 722 });
  });

  test('near the right edge it opens towards the left: its right edge on the anchor\'s', () => {
    const placed = placeMenu(button(900, 50), { width: 240, height: 300 }, VIEWPORT);
    assert.equal(placed.left, 930 - 240);
    assert.equal(placed.top, 74);
  });

  test('an anchor wider than the room still keeps the menu inside: it stops at the margin', () => {
    const placed = placeMenu({ left: 990, top: 50, right: 1100, bottom: 74 }, { width: 240, height: 100 }, VIEWPORT);
    assert.equal(placed.left, 1000 - 4 - 240);
  });

  test('near the bottom it opens above the anchor when it fits there', () => {
    assert.deepEqual(placeMenu(button(100, 700), { width: 240, height: 300 }, VIEWPORT), { left: 100, top: 400, maxHeight: 696 });
  });

  test('too tall for either side, it takes the side with more room and scrolls within it', () => {
    assert.deepEqual(placeMenu(button(100, 300), { width: 240, height: 900 }, VIEWPORT), { left: 100, top: 324, maxHeight: 472 });
    assert.deepEqual(placeMenu(button(100, 600), { width: 240, height: 900 }, VIEWPORT), { left: 100, top: 4, maxHeight: 596 });
  });

  test('wider than the viewport, it starts at the left margin', () => {
    assert.equal(placeMenu(button(500, 50), { width: 1200, height: 100 }, VIEWPORT).left, 4);
  });

  test('opened at a point (the pointer), it stands at the point when there is room, and beside it otherwise', () => {
    const at = (x: number, y: number) => ({ left: x, top: y, right: x, bottom: y });
    assert.deepEqual(placeMenu(at(200, 200), { width: 200, height: 150 }, VIEWPORT), { left: 200, top: 200, maxHeight: 596 });
    const corner = placeMenu(at(950, 750), { width: 200, height: 150 }, VIEWPORT);
    assert.deepEqual([corner.left, corner.top], [750, 600]);
  });
});
