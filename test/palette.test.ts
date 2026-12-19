/**
 * The palette (`src/core/palette.ts`): the named colours link groups are drawn from, and the
 * choice of the next name: entries in order, recycling with a numeric suffix past the end, the
 * first free name winning.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { LINK_GROUP_PALETTE, allocatePaletteName } from '../src/core/palette.ts';

const named = (...names: string[]) => names.map((name) => ({ name }));

describe('LINK_GROUP_PALETTE', () => {
  test('eight colour words in the order the stylesheet\'s tints follow', () => {
    assert.deepEqual([...LINK_GROUP_PALETTE], ['Amber', 'Cyan', 'Violet', 'Lime', 'Rose', 'Slate', 'Teal', 'Coral']);
  });
});

describe('allocatePaletteName', () => {
  test('names come from the palette in order', () => {
    assert.deepEqual(allocatePaletteName([]), { name: 'Amber', paletteIndex: 0 });
    assert.deepEqual(allocatePaletteName(named('Amber')), { name: 'Cyan', paletteIndex: 1 });
    assert.deepEqual(allocatePaletteName(named('Amber', 'Cyan', 'Violet')), { name: 'Lime', paletteIndex: 3 });
  });

  test('past the palette end, names recycle with a numeric suffix and keep the recycled tint', () => {
    const eight = named(...LINK_GROUP_PALETTE);
    assert.deepEqual(allocatePaletteName(eight), { name: 'Amber 2', paletteIndex: 0 });
    assert.deepEqual(allocatePaletteName([...eight, { name: 'Amber 2' }]), { name: 'Cyan 2', paletteIndex: 1 });
    const sixteen = [...eight, ...LINK_GROUP_PALETTE.map((name) => ({ name: `${name} 2` }))];
    assert.deepEqual(allocatePaletteName(sixteen), { name: 'Amber 3', paletteIndex: 0 });
  });

  test('a gap left by pruning or renaming is refilled first', () => {
    assert.deepEqual(allocatePaletteName(named('Cyan', 'Violet')), { name: 'Amber', paletteIndex: 0 });
    assert.deepEqual(allocatePaletteName(named('Amber', 'Violet')), { name: 'Cyan', paletteIndex: 1 });
    const recycled = [...named(...LINK_GROUP_PALETTE).filter(({ name }) => name !== 'Rose'), { name: 'Amber 2' }];
    assert.deepEqual(allocatePaletteName(recycled), { name: 'Rose', paletteIndex: 4 });
  });

  test('a name a person gave that is no palette entry takes nothing from the palette', () => {
    assert.deepEqual(allocatePaletteName(named('Left half', 'Right half')), { name: 'Amber', paletteIndex: 0 });
  });

  test('another palette may be handed in, and recycles the same way', () => {
    const palette = ['Red', 'Blue'];
    assert.deepEqual(allocatePaletteName([], palette), { name: 'Red', paletteIndex: 0 });
    assert.deepEqual(allocatePaletteName(named('Red'), palette), { name: 'Blue', paletteIndex: 1 });
    assert.deepEqual(allocatePaletteName(named('Red', 'Blue'), palette), { name: 'Red 2', paletteIndex: 0 });
    assert.deepEqual(allocatePaletteName(named('Red', 'Blue', 'Red 2'), palette), { name: 'Blue 2', paletteIndex: 1 });
  });
});
