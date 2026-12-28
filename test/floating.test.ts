/** A floating window's arithmetic: it never leaves the viewport, and the edge that is not dragged stays. */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FLOAT_EDGES, isFloatPlace, keepFloatInside, moveFloat, resizeFloat } from '../src/core/floating.ts';

const VIEW = { width: 1000, height: 800 };
const START = { x: 300, y: 200, width: 420, height: 360 };

test('a window is moved, and stops at each side of the viewport', () => {
  assert.deepEqual(moveFloat(START, 20, -30, VIEW), { ...START, x: 320, y: 170 });
  assert.deepEqual(moveFloat(START, -900, -900, VIEW), { ...START, x: 0, y: 0 });
  assert.deepEqual(moveFloat(START, 900, 900, VIEW), { ...START, x: 580, y: 440 });
});

test('a window larger than the viewport is drawn as large as it', () => {
  assert.deepEqual(keepFloatInside({ x: 50, y: 50, width: 1200, height: 900 }, VIEW), { x: 0, y: 0, width: 1000, height: 800 });
});

test('each edge and corner moves alone: the opposite one stays, at the least size and at the viewport too', () => {
  const right = START.x + START.width;
  const bottom = START.y + START.height;
  for (const edge of FLOAT_EDGES) {
    for (const by of [-2000, -40, 0, 40, 2000]) {
      const now = resizeFloat(START, edge, by, by, VIEW);
      const where = `${edge} by ${by}`;
      if (!edge.includes('w')) assert.equal(now.x, START.x, where);
      if (!edge.includes('e')) assert.equal(now.x + now.width, right, where);
      if (!edge.startsWith('n')) assert.equal(now.y, START.y, where);
      if (!edge.includes('s')) assert.equal(now.y + now.height, bottom, where);
      assert.ok(now.width >= 320 && now.height >= 240 && now.x >= 0 && now.y >= 0 && now.x + now.width <= 1000 && now.y + now.height <= 800, where);
    }
  }
  assert.deepEqual(resizeFloat(START, 'se', 40, 50, VIEW), { ...START, width: 460, height: 410 });
  assert.deepEqual(resizeFloat(START, 'nw', 40, 50, VIEW), { x: 340, y: 250, width: 380, height: 310 });
});

test('a window that began smaller than the least size is made no smaller, and does not jump to it', () => {
  const small = { x: 100, y: 100, width: 260, height: 120 };
  assert.deepEqual(resizeFloat(small, 'se', 10, 10, VIEW), { ...small, width: 270, height: 130 });
  assert.deepEqual(resizeFloat(small, 'se', -50, -50, VIEW), small);
});

test('a place read from a store is told from anything else', () => {
  assert.ok(isFloatPlace({ x: 1, y: 2, width: null, height: 300 }));
  for (const value of [null, 'x', {}, { x: 1, y: 2 }, { x: NaN, y: 2, width: null, height: null }, { x: 1, y: 2, width: 0, height: null }]) assert.equal(isFloatPlace(value), false);
});
