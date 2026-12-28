/**
 * The plain helpers of the React layer (`src/react/types.ts`): a type's glyph, a link group's
 * palette slot, the launcher's groups and the name a tab shows. No JSX and no React at run time,
 * so they are exercised directly.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  defineTabType,
  drawableLauncherEntries,
  launcherEntryGroups,
  launcherGroups,
  launcherShortcuts,
  shortcutPlace,
  paletteSlot,
  tabElementIds,
  tabGlyph,
  tabNameOf,
  typedLauncherEntry,
  type LauncherGroup,
  type TabTypeDefinition,
} from '../src/react/types.ts';
import type { TabRecord } from '../src/core/session.ts';
import type { TabHandle } from '../src/react/tab.tsx';
import type { DotabActions } from '../src/react/useDotabSession.ts';

const record = (state: unknown = null): TabRecord => ({ id: 'tab-1', typeId: 'viewer', title: null, state });

describe('tabGlyph', () => {
  test('a type with an icon of its own shows that icon, as given', () => {
    assert.equal(tabGlyph({ icon: 'Nt', title: 'Notes' }), 'Nt');
    assert.equal(tabGlyph({ icon: '✉', title: 'Mail' }), '✉');
  });

  test('an empty icon counts as none: the glyph is made from the title', () => {
    assert.equal(tabGlyph({ icon: '', title: 'Link groups' }), 'LG');
  });

  test('a type that asks for no glyph (icon: null) has the empty string, which is drawn as none', () => {
    assert.equal(tabGlyph({ icon: null, title: 'Notes' }), '');
  });

  test('a title of two words or more gives the initials of its first two, in capitals', () => {
    assert.equal(tabGlyph({ title: 'Link groups' }), 'LG');
    assert.equal(tabGlyph({ title: 'event monitor log' }), 'EM');
    assert.equal(tabGlyph({ title: '  Link \t  groups  ' }), 'LG', 'whatever the spaces between and around');
  });

  test('a one-word title gives its first two letters, in capitals', () => {
    assert.equal(tabGlyph({ title: 'Reports' }), 'RE');
    assert.equal(tabGlyph({ title: 'X' }), 'X');
    assert.equal(tabGlyph({ title: 'ärger' }), 'ÄR');
    assert.equal(tabGlyph({ title: '보고서' }), '보고');
  });

  test('an initial is a whole character, never half of one', () => {
    assert.equal(tabGlyph({ title: '📁 files' }), '📁F');
    assert.equal(tabGlyph({ title: '𝒜𝒷𝒸' }), '𝒜𝒷');
  });

  test('an empty or blank title, or no type at all, shows two question marks', () => {
    assert.equal(tabGlyph({ title: '' }), '??');
    assert.equal(tabGlyph({ title: '   ' }), '??');
    assert.equal(tabGlyph(null), '??');
    assert.equal(tabGlyph(undefined), '??');
  });
});

describe('paletteSlot', () => {
  test('a palette of fewer entries is counted in its own length, the last entry included', () => {
    assert.deepEqual([0, 1, 2, 3, 7, -1].map((index) => paletteSlot(index, 3)), [0, 1, 2, 0, 1, 2]);
    assert.equal(paletteSlot(5, 1), 0);
  });

  test('an index within the eight tints is its own slot', () => {
    for (let index = 0; index < 8; index += 1) assert.equal(paletteSlot(index), index);
  });

  test('past the eighth, the tints come round again', () => {
    assert.equal(paletteSlot(8), 0);
    assert.equal(paletteSlot(9), 1);
    assert.equal(paletteSlot(23), 7);
  });

  test('a negative index comes round from the end', () => {
    assert.equal(paletteSlot(-1), 7);
    assert.equal(paletteSlot(-8), 0);
    assert.equal(paletteSlot(-9), 7);
  });

  test('a fraction holds the integer it carries', () => {
    assert.equal(paletteSlot(2.7), 2);
    assert.equal(paletteSlot(9.99), 1);
    assert.equal(paletteSlot(-1.5), 7);
  });

  test('a value that is no finite number is the first tint', () => {
    assert.equal(paletteSlot(Number.NaN), 0);
    assert.equal(paletteSlot(Number.POSITIVE_INFINITY), 0);
    assert.equal(paletteSlot(Number.NEGATIVE_INFINITY), 0);
  });

  test('whatever it is handed, the slot is one of the eight', () => {
    for (const value of [0, -0, 7, 8, -3, 1e9 + 0.5, -1e9, Number.NaN, 0.1]) {
      const slot = paletteSlot(value);
      assert.ok(Number.isInteger(slot) && slot >= 0 && slot <= 7, `${value} gave ${slot}`);
    }
  });
});

describe('launcherGroups', () => {
  const type = (id: string, category?: string): TabTypeDefinition => (category === undefined ? { id, title: id } : { id, title: id, category });
  const shape = (groups: readonly LauncherGroup[]) => groups.map((group) => [group.id, group.title, group.entries.map((entry) => entry.id)]);

  test('the uncategorised come first, then the given categories in their order, each with its types in theirs', () => {
    const types = [type('reports', 'work'), type('notes'), type('mail', 'people'), type('tasks', 'work'), type('calendar')];
    const groups = launcherGroups(types, [{ id: 'people', title: 'People' }, { id: 'work', title: 'Work' }]);
    assert.deepEqual(shape(groups), [
      [null, null, ['notes', 'calendar']],
      ['people', 'People', ['mail']],
      ['work', 'Work', ['reports', 'tasks']],
    ]);
  });

  test('a given category no type names is left out, and so is an empty uncategorised group', () => {
    const types = [type('reports', 'work')];
    assert.deepEqual(shape(launcherGroups(types, [{ id: 'people', title: 'People' }, { id: 'work', title: 'Work' }])), [
      ['work', 'Work', ['reports']],
    ]);
  });

  test('a category given twice is listed once, under its first title', () => {
    const types = [type('reports', 'work'), type('tasks', 'work')];
    const groups = launcherGroups(types, [{ id: 'work', title: 'Work' }, { id: 'work', title: 'Work again' }]);
    assert.deepEqual(shape(groups), [['work', 'Work', ['reports', 'tasks']]]);
  });

  test('a category nobody gave follows the given ones, in order of first appearance, under its own id', () => {
    const types = [type('a', 'zeta'), type('b', 'work'), type('c', 'alpha'), type('d', 'zeta'), type('e')];
    const groups = launcherGroups(types, [{ id: 'work', title: 'Work' }]);
    assert.deepEqual(shape(groups), [
      [null, null, ['e']],
      ['work', 'Work', ['b']],
      ['zeta', 'zeta', ['a', 'd']],
      ['alpha', 'alpha', ['c']],
    ]);
  });

  test('with no categories given, every category is listed under its own id', () => {
    const groups = launcherGroups([type('a', 'one'), type('b'), type('c', 'one')]);
    assert.deepEqual(shape(groups), [[null, null, ['b']], ['one', 'one', ['a', 'c']]]);
  });

  test('every type is listed exactly once, and no types make no groups', () => {
    const types = [type('a', 'x'), type('b'), type('c', 'y'), type('d', 'x')];
    const listed = launcherGroups(types, [{ id: 'y', title: 'Y' }, { id: 'y', title: 'Y' }]).flatMap((group) => group.entries);
    assert.deepEqual([...listed].sort((left, right) => left.id.localeCompare(right.id)), types);
    assert.deepEqual(launcherGroups([], [{ id: 'work', title: 'Work' }]), []);
  });
});

describe('tabNameOf', () => {
  test('a type without nameOf, or no type at all, names nothing', () => {
    assert.equal(tabNameOf({ id: 'viewer', title: 'Viewer' }, record()), null);
    assert.equal(tabNameOf(null, record()), null);
    assert.equal(tabNameOf(undefined, record()), null);
  });

  test('the name the type gives is the name, read from the tab handed to it', () => {
    const seen: TabRecord[] = [];
    const type: TabTypeDefinition = {
      id: 'viewer',
      title: 'Viewer',
      nameOf: (tab) => {
        seen.push(tab);
        return (tab.state as { name: string }).name;
      },
    };
    const tab = record({ name: 'IMG_0042.JPG' });
    assert.equal(tabNameOf(type, tab), 'IMG_0042.JPG');
    assert.deepEqual(seen, [tab]);
    assert.equal(seen[0], tab);
  });

  test('a nameOf that answers null names nothing', () => {
    assert.equal(tabNameOf({ id: 'viewer', title: 'Viewer', nameOf: () => null }, record()), null);
  });

  test('a nameOf that answers something that is no string names nothing', () => {
    for (const answer of [42, undefined, { name: 'x' }, ['x'], true]) {
      const type = { id: 'viewer', title: 'Viewer', nameOf: () => answer } as unknown as TabTypeDefinition;
      assert.equal(tabNameOf(type, record()), null, JSON.stringify(answer) ?? 'undefined');
    }
  });

  test('a nameOf that throws costs the tab its name, and nothing else: no throw reaches the caller', () => {
    const type: TabTypeDefinition = {
      id: 'viewer',
      title: 'Viewer',
      nameOf: (tab) => (tab.state as { file: { name: string } }).file.name,
    };
    assert.doesNotThrow(() => tabNameOf(type, record(null)));
    assert.equal(tabNameOf(type, record(null)), null);
    assert.equal(tabNameOf(type, record({ file: { name: 'a.bin' } })), 'a.bin');
  });
});

describe('defineTabType', () => {
  test('a definition comes back as it was handed in', () => {
    const definition = { id: 'notes', title: 'Notes', initialState: () => ({ folder: 'inbox' }) };
    assert.equal(defineTabType<{ folder: string }>(definition), definition);
  });
});

describe('tabElementIds', () => {
  test("a tab's element and its body share the desk's prefix and the tab's id", () => {
    assert.deepEqual(tabElementIds('dotab1-', 'tab-4'), { tab: 'dotab1-tab-tab-4', body: 'dotab1-body-tab-4' });
  });

  test('a character an id should not hold is written as its code, so two ids never meet', () => {
    const ids = tabElementIds('p-', 'a b/c');
    assert.equal(ids.tab, 'p-tab-a_20_b_2f_c');
    assert.notEqual(tabElementIds('p-', 'a.b').tab, tabElementIds('p-', 'a,b').tab);
  });

  test('the underscore that opens a code is written as one too: an id that looks like a code meets no other', () => {
    assert.notEqual(tabElementIds('p-', 'a.b').tab, tabElementIds('p-', 'a_2e_b').tab);
    assert.equal(tabElementIds('p-', 'a_b').tab, 'p-tab-a_5f_b');
    const tabIds = ['a.b', 'a_2e_b', 'a_2e__b', 'a__2e_b', 'tab-1', 'tab_1', 'tab 1'];
    assert.equal(new Set(tabIds.map((id) => tabElementIds('p-', id).tab)).size, tabIds.length);
  });
});

describe('DotabActions', () => {
  test('an object of the type a program builds itself need not hold the actions added since (closeOtherTabs, openListItem)', () => {
    // Checked by the type check: without them the object is still the type.
    const own = (actions: Omit<DotabActions, 'closeOtherTabs' | 'openListItem'>): DotabActions => actions;
    assert.equal(typeof own, 'function');
  });
});

describe('TabHandle', () => {
  test('a list with a state of its own opens items of another shape', () => {
    // Checked by the type check: the item's state is not held to the list's.
    const press = (tab: TabHandle<{ filter: string }, { orderId: string }>) =>
      tab.openListItem({ typeId: 'order', state: { orderId: 'o1' }, shared: () => ({ orderId: 'o1' }), name: 'Orders' });
    assert.equal(typeof press, 'function');
  });
});

describe('launcherEntryGroups', () => {
  const entry = (id: string, group?: string) => ({ id, label: id.toUpperCase(), ...(group === undefined ? {} : { group }) });

  test('the entries of one group sit together under its heading, in the order given, each group where its first entry stands', () => {
    const groups = launcherEntryGroups([entry('a', 'North'), entry('b', 'South'), entry('c', 'North'), entry('d', 'South')]);
    assert.deepEqual(groups.map((group) => [group.title, group.entries.map((one) => one.id)]), [['North', ['a', 'c']], ['South', ['b', 'd']]]);
  });

  test('entries that name no group (or an empty one) form a group with no heading, placed the same way', () => {
    const groups = launcherEntryGroups([entry('a', 'North'), entry('b'), entry('c', ''), entry('d', 'North')]);
    assert.deepEqual(groups.map((group) => [group.title, group.entries.map((one) => one.id)]), [['North', ['a', 'd']], [null, ['b', 'c']]]);
  });

  test('no entry, no group', () => {
    assert.deepEqual(launcherEntryGroups([]), []);
  });
});

describe('drawableLauncherEntries', () => {
  const good = { id: 'a', label: 'A', detail: 'first', group: 'North' };
  const plain = { id: 'b', label: 'B' };

  test('a row that cannot be drawn is dropped and counted: a null, an undefined, a number, a row without an id or a label, a second line, glyph or group that is no string', () => {
    const listed = [good, null, undefined, 42, 'c', { id: 'x' }, { label: 'no id' }, { id: 7, label: 'number id' }, { id: 'd', label: 'D', detail: {} }, { id: 'g', label: 'G', glyph: 3 }, { id: 'h', label: 'H', group: null }, plain];
    const { entries, dropped } = drawableLauncherEntries(listed);
    assert.deepEqual(entries, [good, plain]);
    assert.equal(dropped, listed.length - 2);
  });

  test('a list with nothing to drop is handed back as it is, the same array', () => {
    const listed = [good, plain];
    const kept = drawableLauncherEntries(listed);
    assert.equal(kept.entries, listed);
    assert.equal(kept.dropped, 0);
  });

  test('an answer that is no array gives no entry', () => {
    for (const answer of [null, undefined, 'entries', { id: 'a', label: 'A' }]) assert.deepEqual(drawableLauncherEntries(answer), { entries: [], dropped: 0 });
  });
});

describe('the children of a launcher entry', () => {
  const child = { id: 'c', label: 'C' };

  test('an entry whose children can all be drawn is handed on as it is', () => {
    const listed = [{ id: 'a', label: 'A', children: [child] }, { id: 'b', label: 'B', children: [] }];
    const { entries, dropped } = drawableLauncherEntries(listed);
    assert.equal(entries, listed);
    assert.equal(dropped, 0);
  });

  test('a bad child costs that child, and children that are no list count as one; the entry stands', () => {
    const { entries, dropped } = drawableLauncherEntries([
      { id: 'a', label: 'A', children: [null, child, { id: 7, label: 'x' }] },
      { id: 'b', label: 'B', children: 'none' },
      { id: 'd', label: 'D' },
    ]);
    assert.deepEqual(entries, [{ id: 'a', label: 'A', children: [child] }, { id: 'b', label: 'B', children: [] }, { id: 'd', label: 'D' }]);
    assert.equal(dropped, 3);
  });
});

describe('launcherShortcuts', () => {
  const list = (...shortcuts: (string | null | undefined)[]) => shortcuts.map((shortcut, at) => ({ id: `e${at}`, label: `E${at}`, shortcut }));
  const none = (count: number) => list(...Array.from({ length: count }, () => undefined));

  test('the first nine get 1 to 9 where the program says nothing', () => {
    assert.deepEqual(launcherShortcuts(none(11)), ['1', '2', '3', '4', '5', '6', '7', '8', '9', null, null]);
    assert.deepEqual(launcherShortcuts([]), []);
  });

  test('false gives none but the entries\' own, a function the key of each by the entry and its place', () => {
    assert.deepEqual(launcherShortcuts(list(undefined, 'n', undefined), false), [null, 'n', null]);
    const asked: [string, number][] = [];
    const keys = launcherShortcuts(list(undefined, 'x', undefined, null), (entry, place) => {
      asked.push([entry.id, place]);
      return place === 0 ? 'F2' : undefined;
    });
    assert.deepEqual(keys, ['F2', 'x', null, null]);
    assert.deepEqual(asked, [['e0', 0], ['e2', 2]]);
  });

  test("an entry's own key goes before the rule's, and a key given twice is the first one's", () => {
    assert.deepEqual(launcherShortcuts(list(undefined, undefined, '1')), [null, '2', '1']);
    assert.deepEqual(launcherShortcuts(list('n', 'N', undefined)), ['n', null, '3']);
    assert.deepEqual(launcherShortcuts(none(3), () => 'q'), ['q', null, null]);
  });

  test('null is none, and so is what is no key, or a key of the launcher itself', () => {
    const bad = 7 as unknown as string;
    assert.deepEqual(launcherShortcuts(list(null, '', 'Enter', 'ArrowDown', ' ', 'Escape', bad)), [null, null, null, null, null, null, null]);
  });

  test('a pressed key finds its entry, a letter in either case', () => {
    const keys = ['1', null, 'n', 'F2'];
    assert.deepEqual(['1', 'n', 'N', 'F2', 'f2', '2'].map((key) => shortcutPlace(keys, key)), [0, 2, 2, 3, -1, -1]);
  });
});

describe('typedLauncherEntry', () => {
  const labels = ['사업 목록', '초격차26-1', '수요맞춤형', 'Calculator', 'archive', 'Assembly', ' apple'];

  test('one letter goes to the next entry that begins with it, in any case, round the end', () => {
    assert.equal(typedLauncherEntry(labels, -1, 'a'), 4);
    assert.equal(typedLauncherEntry(labels, 4, 'A'), 5);
    assert.equal(typedLauncherEntry(labels, 6, 'a'), 4);
    assert.equal(typedLauncherEntry(labels, 0, 'z'), -1);
    assert.equal(typedLauncherEntry([], -1, 'a'), -1);
    assert.equal(typedLauncherEntry(labels, 2, ''), -1);
  });

  test('the same letter again goes on; other letters keep the place they match', () => {
    assert.equal(typedLauncherEntry(labels, 4, 'aa'), 5);
    assert.equal(typedLauncherEntry(labels, 4, 'as'), 5);
    assert.equal(typedLauncherEntry(labels, 5, 'ass'), 5);
    assert.equal(typedLauncherEntry(labels, 5, 'ax'), -1);
  });

  test('a Hangul consonant stands for the syllables it begins, a syllable for itself', () => {
    assert.equal(typedLauncherEntry(labels, -1, 'ㅅ'), 0);
    assert.equal(typedLauncherEntry(labels, 0, 'ㅅ'), 2);
    assert.equal(typedLauncherEntry(labels, 0, 'ㅊㄱ'), 1);
    assert.equal(typedLauncherEntry(labels, 0, '수'), 2);
    assert.equal(typedLauncherEntry(labels, 0, 'ㅎ'), -1);
  });
});
