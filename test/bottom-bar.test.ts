/**
 * Which groups of the bottom bar stand on it and which go into its list, and what the component may
 * never say: figures that change every second are not announced. What it looks like and how it is
 * worked is the browser's to show (`test/browser/`, the suite `bottombar`).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

import { groupsPutAway, type MeasuredGroup } from '../src/react/bottomBarFit.ts';

const group = (id: string, width: number, priority = 0): MeasuredGroup => ({ id, width, priority });
const MORE = 52;

describe('the groups put away', () => {
  test('none while all fit, to the last pixel, and no room is kept for the button then', () => {
    const groups = [group('a', 100), group('b', 200)];
    assert.deepEqual(groupsPutAway(groups, 300, MORE), []);
    assert.deepEqual(groupsPutAway(groups, 299, MORE), ['b']);
    assert.deepEqual(groupsPutAway([], 0, MORE), []);
  });

  test('widths that a browser gives in fractions are not said to be too wide for it', () => {
    assert.deepEqual(groupsPutAway([group('a', 100.1), group('b', 200.2)], 300, MORE), []);
  });

  test('the least priority goes first, whatever its place; of equals the last on the bar', () => {
    const groups = [group('low', 100, 0), group('high', 100, 2), group('mid', 100, 1), group('mid too', 100, 1)];
    assert.deepEqual(groupsPutAway(groups, 399, MORE), ['low']);
    assert.deepEqual(groupsPutAway(groups, 340, MORE), ['low', 'mid too']);
    assert.deepEqual(groupsPutAway(groups, 200, MORE), ['low', 'mid', 'mid too']);
  });

  test('the button that lists them has its room: the groups that stay never reach under it', () => {
    assert.deepEqual(groupsPutAway([group('a', 100), group('b', 100), group('c', 10)], 205, MORE), ['b', 'c']);
  });

  test('all go where not even one fits', () => {
    assert.deepEqual(groupsPutAway([group('a', 400, 5), group('b', 300)], 360, MORE), ['a', 'b']);
  });

  test('at every width what stands fits, and a narrower bar shows no group that a wider one put away', () => {
    const groups = [group('a', 288, 2), group('b', 288, 1), group('c', 120, 1), group('d', 166), group('e', 251, 3), group('f', 124)];
    const all = groups.reduce((sum, one) => sum + one.width, 0);
    let before: readonly string[] = [];
    for (let room = all + 10; room >= 0; room -= 1) {
      const away = groupsPutAway(groups, room, MORE);
      const stands = groups.filter((one) => !away.includes(one.id)).reduce((sum, one) => sum + one.width, 0);
      if (stands > 0) assert.ok(stands + (away.length > 0 ? MORE : 0) <= room + 0.5, `${room}: ${stands}`);
      assert.ok(before.every((id) => away.includes(id)), `${room}: ${before.join()} then ${away.join()}`);
      before = away;
    }
    assert.equal(before.length, groups.length);
  });
});

test('the bar is no live region: nothing in it is announced as it changes', () => {
  const source = readFileSync(new URL('../src/react/BottomBar.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /aria-live|role="(?:status|alert|log|timer)"/);
});
