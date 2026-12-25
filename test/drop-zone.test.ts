/**
 * The geometry of dropping a dragged tab on a window's body (`src/core/dropZone.ts`): which zone a
 * point falls in, which zone a window offers, and the split an edge asks for.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { DROP_EDGE_FRACTION, dropZoneAt, offeredDropZone, splitForZone } from '../src/core/dropZone.ts';

describe('dropZoneAt', () => {
  test('the middle of the body is the centre zone', () => {
    assert.equal(dropZoneAt(200, 100, 400, 200), 'centre');
  });

  test('each edge band reads as that edge, the nearest edge winning', () => {
    assert.equal(dropZoneAt(10, 100, 400, 200), 'left');
    assert.equal(dropZoneAt(390, 100, 400, 200), 'right');
    assert.equal(dropZoneAt(200, 5, 400, 200), 'top');
    assert.equal(dropZoneAt(200, 195, 400, 200), 'bottom');
    // Inside both the left band and the top band, nearer the top.
    assert.equal(dropZoneAt(60, 10, 400, 200), 'top');
    // Inside both, nearer the left.
    assert.equal(dropZoneAt(10, 40, 400, 200), 'left');
    // Inside both the right band and the bottom band, nearer the bottom, then nearer the right.
    assert.equal(dropZoneAt(340, 190, 400, 200), 'bottom');
    assert.equal(dropZoneAt(395, 160, 400, 200), 'right');
  });

  test('the band is exactly DROP_EDGE_FRACTION of the dimension, inclusive', () => {
    const width = 400;
    const onBoundary = width * DROP_EDGE_FRACTION;
    assert.equal(dropZoneAt(onBoundary, 100, width, 200), 'left');
    assert.equal(dropZoneAt(onBoundary + 1, 100, width, 200), 'centre');
  });

  test('the far edges\' bands are inclusive too, measured from those edges', () => {
    const height = 200;
    assert.equal(dropZoneAt(400 - 400 * DROP_EDGE_FRACTION, 100, 400, height), 'right');
    assert.equal(dropZoneAt(400 - 400 * DROP_EDGE_FRACTION - 1, 100, 400, height), 'centre');
    assert.equal(dropZoneAt(200, height - height * DROP_EDGE_FRACTION, 400, height), 'bottom');
    assert.equal(dropZoneAt(200, height - height * DROP_EDGE_FRACTION - 1, 400, height), 'centre');
  });

  test('the band is a fraction of each dimension, so a wide body\'s side bands are wider than its top band', () => {
    // 90 px from the left of an 800 × 100 body is inside the left band (200 px wide) and far from the
    // top band (25 px high).
    assert.equal(dropZoneAt(90, 50, 800, 100), 'left');
    assert.equal(dropZoneAt(400, 20, 800, 100), 'top');
  });

  test('a zero-sized body is all centre rather than a division by zero', () => {
    assert.equal(dropZoneAt(0, 0, 0, 0), 'centre');
    assert.equal(dropZoneAt(5, 5, 0, 10), 'centre');
    assert.equal(dropZoneAt(5, 5, 10, 0), 'centre');
  });
});

describe('splitForZone', () => {
  test('the four edges map onto the split direction and placement; the centre is a move', () => {
    assert.deepEqual(splitForZone('left'), { direction: 'row', placement: 'before' });
    assert.deepEqual(splitForZone('right'), { direction: 'row', placement: 'after' });
    assert.deepEqual(splitForZone('top'), { direction: 'column', placement: 'before' });
    assert.deepEqual(splitForZone('bottom'), { direction: 'column', placement: 'after' });
    assert.equal(splitForZone('centre'), null);
  });
});

/**
 * The collapsed strip stands for every window at once and shows none. A tab dropped on an edge
 * of its body would make a window nobody saw until the viewport was widened.
 */
describe('offeredDropZone', () => {
  test('a window offers the zone under the point', () => {
    for (const zone of ['left', 'right', 'top', 'bottom', 'centre'] as const) assert.equal(offeredDropZone(zone, false), zone);
  });

  test('the collapsed strip offers the centre everywhere, so no drop on it splits', () => {
    for (const zone of ['left', 'right', 'top', 'bottom', 'centre'] as const) {
      assert.equal(offeredDropZone(zone, true), 'centre', zone);
      assert.equal(splitForZone(offeredDropZone(zone, true)), null, zone);
    }
    // The same point on a window that is one: the edge still splits.
    assert.deepEqual(splitForZone(offeredDropZone(dropZoneAt(10, 100, 400, 200), false)), { direction: 'row', placement: 'before' });
    assert.equal(splitForZone(offeredDropZone(dropZoneAt(10, 100, 400, 200), true)), null);
  });

  test('a stacked desk divides downwards alone: the left edge is the upper half, the right edge the lower', () => {
    assert.deepEqual((['left', 'right', 'top', 'bottom', 'centre'] as const).map((zone) => offeredDropZone(zone, false, true)), ['top', 'bottom', 'top', 'bottom', 'centre']);
    assert.equal(offeredDropZone('left', true, true), 'centre', 'one strip divides nothing');
    // Kept across, so that a wide desk shows the two side by side, the upper one at the left.
    assert.deepEqual(splitForZone('top', true), { direction: 'row', placement: 'before' });
    assert.deepEqual(splitForZone('bottom', true), { direction: 'row', placement: 'after' });
    assert.equal(splitForZone('centre', true), null);
  });
});
