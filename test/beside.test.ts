/**
 * An item opened beside its list (`src/core/beside.ts`): the side and the share by the list's own
 * window, the link made for the two and found again, and the one rule of a press on an item.
 * `reports` stands for the list and `viewer` for its items; the link holds the item pressed.
 */

import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  BESIDE_STEPS,
  besidePlace,
  besidePlaceIn,
  isBesideLinkGroup,
  openLinkedBeside,
  openListItem,
  pressListItem,
  standingBesideLink,
  type PressListItemArgs,
} from '../src/core/beside.ts';
import { createLinkGroupWithTab, linkGroupOf, renameLinkGroup, setTabLinkGroup } from '../src/core/linkGroups.ts';
import { decodeSession, encodeSession } from '../src/core/persistence.ts';
import {
  closeTab,
  createDefaultSession,
  findTab,
  focusTab,
  moveTab,
  openTab,
  resetTabIdCounterForTests,
  splitWindowWithTab,
  type LinkGroup,
  type Session,
} from '../src/core/session.ts';
import { layoutWindowTree, listWindows, parentSplit, resetWindowIdCounterForTests, windowHoldingTab } from '../src/core/windowTree.ts';
import { TYPES } from './helpers/types.ts';

interface Item { readonly item: number }
interface Shared { readonly item: number; readonly page: number | null }
type Desk = Session<Item | null, Shared>;

/** The ids start again, as on a page load. */
function resetIds(): void {
  resetTabIdCounterForTests();
  resetWindowIdCounterForTests();
}
beforeEach(resetIds);

const HALF = { direction: 'row', share: 1 / 2, kind: 'follow' } as const;
const LIST = 'tab-1';

/** A desk of its own whose one window holds the list, `tab-1`. */
function withList(): Desk {
  resetIds();
  return openTab(createDefaultSession<Item | null, Shared>(), { typeId: 'reports' }, TYPES);
}

/** A press on item `item` of the list. */
function args(item: number, extra: Partial<PressListItemArgs<Item | null, Shared>> = {}): PressListItemArgs<Item | null, Shared> {
  return { tabId: LIST, typeId: 'viewer', state: { item }, scope: 'reports', shared: () => ({ item, page: null }), name: 'Reports', place: HALF, ...extra };
}
const press = (session: Desk, item: number, extra: Partial<PressListItemArgs<Item | null, Shared>> = {}) => pressListItem(session, args(item, extra), TYPES);

/** The list with item 1 opened beside it: the desk, and the item's tab. */
function pair(): { readonly desk: Desk; readonly item: string } {
  const desk = press(withList(), 1).session;
  return { desk, item: desk.focusedTabId! };
}

/** That pair with the list closed and opened again in a window of its own; the new list's tab is in no link. */
function reopened(): { readonly desk: Desk; readonly item: string; readonly list: string } {
  const { desk, item } = pair();
  const closed = closeTab(desk, { tabId: LIST });
  const next = splitWindowWithTab(closed, { windowId: listWindows(closed.tree)[0]!.id, direction: 'row', typeId: 'reports' }, TYPES);
  return { desk: next, item, list: next.focusedTabId! };
}

const counts = (session: Desk) => [listWindows(session.tree).length, session.tabs.length, session.linkGroups.length];
const front = (session: Desk, tabId: string) => windowHoldingTab(session.tree, tabId)!.activeTabId;

describe('besidePlace', () => {
  test('a half from 1,200 pixels of the longer side, a third from 1,800, a quarter from 2,400, nothing under', () => {
    const steps = [[1199, null], [1200, 1 / 2], [1799, 1 / 2], [1800, 1 / 3], [2399, 1 / 3], [2400, 1 / 4], [9000, 1 / 4]] as const;
    for (const [px, share] of steps) {
      const at = (direction: 'row' | 'column') => (share === null ? null : { direction, share, kind: 'follow' });
      assert.deepEqual(besidePlace(px, 700), at('row'), `${px} wide`);
      assert.deepEqual(besidePlace(px, px), at('row'), `${px} square`);
      assert.deepEqual(besidePlace(700, px), at('column'), `${px} tall`);
    }
    assert.equal(besidePlace(1100, 1000), null, 'the two sides together do not count');
  });

  test('the size is taken to the whole pixel', () => {
    assert.ok(3600 * (1 / 3) <= 1200);
    assert.deepEqual(besidePlace(1199.9999999999998, 700), HALF);
    assert.equal(besidePlace(1199.4, 700), null);
  });

  test('steps of a program\'s own, in any order; a size that is none reaches no step', () => {
    const steps = [{ from: 500, share: 0.4 }, { from: 900, share: 0.2 }];
    assert.deepEqual(besidePlace(899, 10, steps), { direction: 'row', share: 0.4, kind: 'follow' });
    assert.deepEqual(besidePlace(900, 10, steps), { direction: 'row', share: 0.2, kind: 'follow' });
    assert.equal(besidePlace(4000, 10, []), null);
    assert.equal(besidePlace(Number.NaN, 10), null);
    assert.deepEqual(BESIDE_STEPS.map((step) => step.from), [2400, 1800, 1200]);
  });
});

describe('besidePlaceIn', () => {
  test('the list\'s own window decides, by its part of the plane', () => {
    const alone = withList();
    const window = listWindows(alone.tree)[0]!.id;
    const split = splitWindowWithTab(alone, { windowId: window, direction: 'row', typeId: 'notes' }, TYPES);
    assert.deepEqual(besidePlaceIn(alone, LIST, { width: 1200, height: 900 }), HALF);
    assert.equal(besidePlaceIn(split, LIST, { width: 1200, height: 900 }), null);
    assert.deepEqual(besidePlaceIn(split, LIST, { width: 2400, height: 900 }), HALF, 'half of 2,400 is its 1,200, dividers or not');
    assert.deepEqual(besidePlaceIn(split, LIST, { width: 2400, height: 1800 }), { direction: 'column', share: 1 / 3, kind: 'follow' });
    assert.deepEqual(besidePlaceIn(split, LIST, { width: 1000, height: 300 }, [{ from: 500, share: 0.3 }]), { direction: 'row', share: 0.3, kind: 'follow' });
  });

  test('on a stacked desk the place is by the height the list\'s window has there, and kept as one across', () => {
    const steps = [{ from: 700, share: 1 / 3 }, { from: 400, share: 1 / 2 }];
    const alone = withList();
    const split = splitWindowWithTab(alone, { windowId: listWindows(alone.tree)[0]!.id, direction: 'row', typeId: 'notes' }, TYPES);
    const place = (session: Desk, width: number, height: number) => besidePlaceIn(session, LIST, { width, height }, steps, true);
    assert.deepEqual(place(alone, 460, 800), { direction: 'row', share: 1 / 3, kind: 'follow' });
    assert.deepEqual(place(alone, 576, 560), { direction: 'row', share: 1 / 2, kind: 'follow' }, 'drawn down there, side by side on a wide desk');
    assert.equal(place(alone, 576, 390), null, 'the width does not count');
    assert.deepEqual(place(split, 460, 800), { direction: 'row', share: 1 / 2, kind: 'follow' }, 'half of the height, though across in the session');
    assert.equal(place(split, 460, 700), null);
    assert.equal(besidePlaceIn(alone, LIST, { width: 460, height: 800 }, undefined, true), null, 'the steps unless given reach no narrow screen');
  });

  test('a tab no window holds has no place', () => {
    assert.equal(besidePlaceIn(withList(), 'tab-404', { width: 5000, height: 900 }), null);
  });
});

describe('openLinkedBeside', () => {
  test('the list\'s window splits at the place, the item alone in the new part, focused, and the two are linked', () => {
    for (const [direction, share] of [['row', 1 / 2], ['row', 1 / 3], ['row', 1 / 4], ['column', 1 / 3]] as const) {
      const before = withList();
      const next = openLinkedBeside(before, args(7, { place: { direction, share } }), TYPES);
      const item = findTab(next, next.focusedTabId!)!;
      assert.deepEqual([item.typeId, item.state], ['viewer', { item: 7 }]);
      const window = windowHoldingTab(next.tree, item.id)!;
      assert.deepEqual(window.tabIds, [item.id]);
      const { split, side } = parentSplit(next.tree, window.id)!;
      assert.equal(side, 'second', 'the list keeps the left, or the top');
      assert.equal(split.direction, direction);
      assert.ok(Math.abs(split.ratio - (1 - share)) < 1e-9);
      assert.deepEqual(next.linkGroups, [{ id: 'beside-1', name: 'Reports', paletteIndex: 7, scope: 'reports', members: ['tab-1', item.id], shared: { item: 7, page: null } }]);
    }
  });

  test('only the list\'s own window is divided', () => {
    const alone = withList();
    const beside = splitWindowWithTab(alone, { windowId: listWindows(alone.tree)[0]!.id, direction: 'row', typeId: 'notes' }, TYPES);
    const next = openLinkedBeside(beside, args(1), TYPES);
    assert.deepEqual(layoutWindowTree(next.tree).windows.map((slot) => slot.rect.width), [0.25, 0.25, 0.5]);
  });

  test('without a place it is the right half', () => {
    const next = openLinkedBeside(withList(), args(1, { place: null }), TYPES);
    const { split } = parentSplit(next.tree, windowHoldingTab(next.tree, LIST)!.id)!;
    assert.deepEqual([split.direction, split.ratio], ['row', 0.5]);
  });

  test('a linked list splits nothing more: its item\'s tab comes forward, driven', () => {
    const { desk, item } = pair();
    const next = openLinkedBeside(focusTab(desk, { tabId: LIST }), args(2), TYPES);
    assert.deepEqual(counts(next), counts(desk));
    assert.equal(next.focusedTabId, item);
    assert.deepEqual(next.linkGroups[0]!.shared, { item: 2, page: null });
  });

  test('`shared` is told what the link held, and whether it has an item\'s tab', () => {
    const calls: unknown[] = [];
    const shared = (held: Shared | null, open: boolean): Shared => {
      calls.push([held, open]);
      return open && held !== null ? held : { item: 5, page: null };
    };
    const first = openLinkedBeside(withList(), args(5, { shared }), TYPES);
    const second = openLinkedBeside(first, args(6, { shared }), TYPES);
    openLinkedBeside(closeTab(second, { tabId: second.focusedTabId! }), args(6, { shared }), TYPES);
    assert.deepEqual(calls, [[null, false], [{ item: 5, page: null }, true], [{ item: 5, page: null }, false]]);
    assert.deepEqual(second.linkGroups[0]!.shared, { item: 5, page: null }, 'the program left it as it was');
  });

  test('a list whose item was closed keeps its link, the name a person gave it and its tint', () => {
    const { desk, item } = pair();
    const renamed = closeTab(renameLinkGroup(desk, { groupId: 'beside-1', name: 'Mine' }), { tabId: item });
    const next = openLinkedBeside(renamed, args(2), TYPES);
    assert.deepEqual(next.linkGroups, [{ ...renamed.linkGroups[0]!, members: [LIST, next.focusedTabId!], shared: { item: 2, page: null } }]);
  });

  test('a list linked over something else is given a link of its own, whose id is not one just emptied', () => {
    const other: LinkGroup<Shared> = { id: 'beside-3', name: 'Else', paletteIndex: 0, scope: 'else', members: [LIST], shared: { item: 0, page: null } };
    const next = openLinkedBeside({ ...withList(), linkGroups: [other] }, args(1), TYPES);
    assert.deepEqual(next.linkGroups.map((group) => [group.id, group.scope]), [['beside-4', 'reports']]);
  });

  test('without a list\'s name the link is one of the palette\'s, as a person makes it', () => {
    const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    for (const [name, given, expected] of [[null, undefined, 'Amber'], [undefined, names, 'A'], ['  ', undefined, 'Amber']] as const) {
      const [group] = openLinkedBeside(withList(), args(1, { name, names: given }), TYPES).linkGroups;
      assert.deepEqual([group!.id, group!.name, group!.paletteIndex, isBesideLinkGroup(group!)], ['lg-1', expected, 0, false]);
    }
  });

  test('a name another link has is numbered, whoever made that link', () => {
    let desk = openTab(withList(), { typeId: 'notes' }, TYPES);
    desk = createLinkGroupWithTab(desk, { tabId: desk.focusedTabId!, scope: null, shared: { item: 0, page: null } });
    desk = renameLinkGroup(desk, { groupId: 'lg-1', name: 'Reports' });
    const next = openLinkedBeside(desk, args(1), TYPES);
    assert.deepEqual(next.linkGroups.map((group) => [group.id, group.name]), [['lg-1', 'Reports'], ['beside-1', 'Reports 2']]);
  });

  test('links take the last tint no other holds, and when all are held the last the fewest hold', () => {
    let desk = createLinkGroupWithTab(withList(), { tabId: LIST, scope: null, shared: { item: 0, page: null } });
    const tints: number[] = [];
    for (let index = 0; index < 9; index += 1) {
      desk = openTab(desk, { typeId: 'editor' }, TYPES);
      const list = desk.focusedTabId!;
      desk = openLinkedBeside(desk, args(index, { tabId: list, name: `List ${String.fromCharCode(65 + index)}` }), TYPES);
      tints.push(linkGroupOf(desk, list)!.paletteIndex);
    }
    assert.deepEqual(tints, [7, 6, 5, 4, 3, 2, 1, 7, 6]);
  });

  test("a palette of the program's own gives a named link one of its tints, the last the fewest hold, and an unnamed one its name and first free tint", () => {
    const palette = ['Red', 'Blue', 'Team'];
    let desk = createLinkGroupWithTab(withList(), { tabId: LIST, scope: null, shared: { item: 0, page: null }, palette });
    const made: [string, number][] = [];
    for (const name of ['A', null, 'B', null, 'C']) {
      desk = openTab(desk, { typeId: 'editor' }, TYPES);
      const list = desk.focusedTabId!;
      desk = openLinkedBeside(desk, args(1, { tabId: list, name, palette }), TYPES);
      const group = linkGroupOf(desk, list)!;
      made.push([group.name, group.paletteIndex]);
    }
    assert.deepEqual(made, [['A', 2], ['Blue', 1], ['B', 2], ['Red 2', 0], ['C', 1]]);
    const older = { ...desk, linkGroups: desk.linkGroups.slice(0, 1).map((held) => ({ ...held, paletteIndex: 5 })) };
    const last = openTab(older, { typeId: 'editor' }, TYPES);
    const beside = openLinkedBeside(last, args(1, { tabId: last.focusedTabId!, name: 'D', palette }), TYPES);
    assert.equal(linkGroupOf(beside, last.focusedTabId!)!.paletteIndex, 1, 'a place past the end of the palette holds the tint it is drawn with');
    const [group] = openLinkedBeside(withList(), args(1, { name: null, palette, names: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] }), TYPES).linkGroups;
    assert.equal(group!.name, 'A', 'names given with the call win');
  });

  test('a single-instance type open elsewhere is not opened twice: it comes forward there and joins the list', () => {
    const alone = withList();
    const beside = splitWindowWithTab(alone, { windowId: listWindows(alone.tree)[0]!.id, direction: 'row', typeId: 'notes' }, TYPES);
    const notes = beside.focusedTabId!;
    const desk = createLinkGroupWithTab(beside, { tabId: notes, scope: null, shared: { item: 0, page: null } });
    const next = openLinkedBeside(desk, args(3, { typeId: 'notes', place: { direction: 'row', share: 1 / 4 }, title: 'Three' }), TYPES);
    assert.equal(next.tree, desk.tree, 'no window is split or resized');
    assert.equal(next.focusedTabId, notes);
    assert.equal(findTab(next, notes)!.title, 'Three');
    assert.deepEqual(next.linkGroups.map((group) => [group.id, group.members]), [['beside-1', [LIST, notes]]]);
  });

  test('a title is the item\'s: the driven tabs take the one given, and keep theirs when none is', () => {
    const { desk, item } = pair();
    let two = openTab(desk, { typeId: 'viewer' }, TYPES);
    const second = two.focusedTabId!;
    two = setTabLinkGroup(two, { tabId: second, groupId: 'beside-1' });
    const titles = (session: Desk) => [LIST, item, second].map((id) => findTab(session, id)!.title);
    const given = openLinkedBeside(two, args(2, { title: 'Two' }), TYPES);
    assert.deepEqual(titles(given), [null, 'Two', 'Two'], 'every tab that shows the item, and not the list');
    assert.deepEqual(titles(openLinkedBeside(given, args(3), TYPES)), [null, 'Two', 'Two']);
    assert.deepEqual(titles(openLinkedBeside(given, args(3, { title: null }), TYPES)), [null, null, null]);
    assert.deepEqual(titles(press(given, 3, { title: 'Three' }).session), [null, 'Three', 'Three']);
    assert.equal(findTab(press(withList(), 1, { title: 'One' }).session, 'tab-2')!.title, 'One', 'a new tab too');
  });

  test('a list that is not open, a type nobody registered and a list that is its own item change nothing', () => {
    const desk = withList();
    assert.equal(openLinkedBeside(desk, args(1, { tabId: 'tab-404' }), TYPES), desk);
    assert.equal(openLinkedBeside(desk, args(1, { typeId: 'nobody' }), TYPES), desk);
    assert.equal(openLinkedBeside(desk, args(1, { typeId: 'reports' }), TYPES), desk);
  });
});

describe('pressListItem', () => {
  test('beside: a list in no link opens the item at its side', () => {
    const before = withList();
    const answer = press(before, 1);
    assert.equal(answer.how, 'beside');
    assert.equal(answer.shared, null);
    assert.deepEqual(answer.session.linkGroups[0]!.shared, { item: 1, page: null });
    assert.deepEqual(counts(answer.session), [2, 2, 1]);
  });

  test('tab: without room, on a collapsed desk or against the person\'s way the session is left for the program', () => {
    const desk = withList();
    for (const extra of [{ place: null }, { collapsed: true }, { beside: false }, { tabId: 'tab-404' }, { typeId: 'nobody' }]) {
      assert.deepEqual(press(desk, 1, extra), { how: 'tab', session: desk, shared: null });
      assert.equal(press(desk, 1, extra).session, desk);
    }
  });

  test('drive: a linked list shows the item in the tab at its side, whatever the room or the way, and keeps the focus', () => {
    const desk = focusTab(pair().desk, { tabId: LIST });
    for (const extra of [{}, { place: null }, { beside: false }]) {
      const answer = press(desk, 2, extra);
      assert.equal(answer.how, 'drive');
      assert.deepEqual(answer.shared, { item: 2, page: null });
      assert.deepEqual(answer.session, { ...desk, linkGroups: [{ ...desk.linkGroups[0]!, shared: { item: 2, page: null } }] });
    }
    assert.equal(press(desk, 1).session, desk, 'the item it shows already changes nothing');
  });

  test('drive: a link a person made is driven like any other, and keeps its name', () => {
    const { desk, item } = pair();
    let byHand = createLinkGroupWithTab(desk, { tabId: LIST, scope: 'reports', shared: { item: 0, page: null } });
    byHand = setTabLinkGroup(byHand, { tabId: item, groupId: 'lg-1' });
    const answer = press(focusTab(byHand, { tabId: LIST }), 2);
    assert.equal(answer.how, 'drive');
    assert.deepEqual(answer.session.linkGroups.map((group) => [group.id, group.name, group.shared.item]), [['lg-1', 'Amber', 2]]);
  });

  test('forward: a linked tab behind another comes forward and is focused, whichever way is on', () => {
    const { desk, item } = pair();
    const covered = focusTab(openTab(desk, { typeId: 'notes' }, TYPES), { tabId: LIST });
    assert.notEqual(front(covered, item), item);
    for (const extra of [{}, { place: null }, { beside: false }]) {
      const answer = press(covered, 2, extra);
      assert.equal(answer.how, 'forward');
      assert.deepEqual([answer.session.focusedTabId, front(answer.session, item)], [item, item]);
      assert.deepEqual(answer.session.linkGroups[0]!.shared, { item: 2, page: null });
    }
    assert.equal(press(covered, 1).session.focusedTabId, item, 'the item it shows already comes forward too');
  });

  test('forward: a collapsed desk shows the linked tab in front', () => {
    const { desk, item } = pair();
    const answer = press(focusTab(desk, { tabId: LIST }), 2, { collapsed: true });
    assert.deepEqual([answer.how, answer.session.focusedTabId], ['forward', item]);
  });

  test('of several linked tabs the one in front is the one shown', () => {
    const { desk, item } = pair();
    let two = openTab(desk, { typeId: 'viewer' }, TYPES);
    const second = two.focusedTabId!;
    two = focusTab(setTabLinkGroup(two, { tabId: second, groupId: 'beside-1' }), { tabId: LIST });
    assert.notEqual(second, item);
    assert.equal(press(two, 2).how, 'drive');
    assert.equal(press(two, 2, { collapsed: true }).session.focusedTabId, second);
  });

  test('join: a list closed and opened again joins the link made beside it, which needs no room', () => {
    const { desk, item, list } = reopened();
    for (const place of [HALF, null]) {
      const answer = press(desk, 2, { tabId: list, place });
      assert.equal(answer.how, 'join');
      assert.equal(answer.session.focusedTabId, list);
      assert.equal(answer.session.tree, desk.tree);
      assert.deepEqual(answer.session.linkGroups, [{ ...desk.linkGroups[0]!, members: [item, list], shared: { item: 2, page: null } }]);
      assert.deepEqual(answer.shared, { item: 2, page: null });
    }
    assert.equal(press(desk, 2, { tabId: list, beside: false }).session, desk, 'not against the person\'s way');
  });

  test('join: the list has the focus, wherever it was', () => {
    const { desk, item, list } = reopened();
    const answer = press(focusTab(desk, { tabId: item }), 2, { tabId: list });
    assert.deepEqual([answer.how, answer.session.focusedTabId], ['join', list]);
  });

  test('a link over something else is not driven, though it holds a tab of the items\' type', () => {
    const { desk } = pair();
    const other = { ...desk, linkGroups: [{ ...desk.linkGroups[0]!, scope: 'else' }] };
    assert.equal(press(other, 2).how, 'beside');
    assert.equal(press(other, 2, { place: null }).session, other);
  });

  test('a list whose items are of its own type does not take itself for one', () => {
    const lone = openTab(createDefaultSession<Item | null, Shared>(), { typeId: 'viewer' }, TYPES);
    const list = lone.focusedTabId!;
    const linked = createLinkGroupWithTab(lone, { tabId: list, scope: 'reports', shared: { item: 0, page: null } });
    assert.equal(press(linked, 1, { tabId: list, place: null }).how, 'tab');
    const { how, session } = press(linked, 1, { tabId: list });
    assert.deepEqual([how, counts(session)], ['beside', [2, 2, 1]]);
  });

  test('forward: a list that joins a link whose tab is behind another brings it forward', () => {
    const { desk, item, list } = reopened();
    const covered = focusTab(openTab(desk, { typeId: 'notes', windowId: windowHoldingTab(desk.tree, item)!.id }, TYPES), { tabId: list });
    const answer = press(covered, 2, { tabId: list });
    assert.deepEqual([answer.how, answer.session.focusedTabId], ['forward', item]);
    assert.deepEqual(answer.session.linkGroups[0]!.members, [item, list]);
  });

  test('a link a person renamed, or made and gave the list\'s name, is left alone', () => {
    const { desk, item, list } = reopened();
    const renamed = renameLinkGroup(desk, { groupId: 'beside-1', name: 'Mine' });
    let byHand = createLinkGroupWithTab(desk, { tabId: item, scope: 'reports', shared: { item: 1, page: null } });
    byHand = renameLinkGroup(byHand, { groupId: 'lg-1', name: 'Reports' });
    for (const held of [renamed, byHand]) {
      const answer = press(held, 2, { tabId: list });
      assert.equal(answer.how, 'beside');
      assert.equal(answer.session.linkGroups[0], held.linkGroups[0]);
      assert.equal(answer.session.linkGroups.length, 2);
    }
  });
});

describe('standingBesideLink', () => {
  const asked = { name: 'Reports', scope: 'reports', typeId: 'viewer' };

  test('the list\'s link by its name, numbered or not, over the same scope, while it holds an item', () => {
    const { desk } = reopened();
    const [link] = desk.linkGroups;
    const named = (name: string) => standingBesideLink(renameLinkGroup(desk, { groupId: 'beside-1', name }), asked);
    assert.equal(standingBesideLink(desk, asked), link);
    assert.equal(standingBesideLink(desk, { ...asked, name: ' Reports ' }), link);
    assert.equal(named('Reports 2')?.id, 'beside-1');
    assert.equal(named('Reports two'), null);
    assert.equal(named('Reports2'), null);
    assert.equal(standingBesideLink(desk, { ...asked, name: 'Report' }), null);
    assert.equal(standingBesideLink(desk, { ...asked, name: '' }), null);
    assert.equal(standingBesideLink(desk, { ...asked, scope: null }), null);
    assert.equal(standingBesideLink(desk, { ...asked, typeId: 'editor' }), null);
  });

  test('a list whose own name ends in a number finds its link', () => {
    const desk = openLinkedBeside(withList(), args(1, { name: 'Shelf 2' }), TYPES);
    assert.equal(standingBesideLink(desk, { ...asked, name: 'Shelf 2' })?.id, 'beside-1');
  });

  test('of several, the one whose item is in front, else the last made', () => {
    const { desk, item, list } = reopened();
    const second = openTab(desk, { typeId: 'viewer', windowId: windowHoldingTab(desk.tree, item)!.id }, TYPES);
    const other = second.focusedTabId!;
    const two: Desk = { ...second, linkGroups: [desk.linkGroups[0]!, { ...desk.linkGroups[0]!, id: 'beside-2', name: 'Reports 2', members: [other] }] };
    const found = (session: Desk) => standingBesideLink(focusTab(session, { tabId: list }), asked)?.id;
    assert.equal(found(focusTab(two, { tabId: item })), 'beside-1');
    assert.equal(found(two), 'beside-2');
    assert.equal(found(openTab(two, { typeId: 'notes', windowId: windowHoldingTab(two.tree, item)!.id }, TYPES)), 'beside-2');
  });
});

describe('alongside: a list with a second kind of item', () => {
  /** A press on an item of the second kind, which opens in an `editor`, with no room for a split. */
  const pressSecond = (session: Desk, item: number, extra: Partial<PressListItemArgs<Item | null, Shared>> = {}) =>
    press(session, item, { typeId: 'editor', alongside: ['viewer'], place: null, ...extra });
  const rects = (session: Desk) => layoutWindowTree(session.tree).windows.map((slot) => slot.rect);
  const windowOf = (session: Desk, tabId: string) => windowHoldingTab(session.tree, tabId)!;

  test('it opens in the window of the first kind, in front, focused and linked, and nothing splits', () => {
    const { desk, item } = pair();
    const listed = focusTab(desk, { tabId: LIST });
    for (const place of [null, HALF]) {
      const calls: unknown[] = [];
      const { how, session, shared } = pressSecond(listed, 9, {
        place, title: 'Nine', shared: (held, open) => { calls.push([held, open]); return { item: 1, page: 9 }; },
      });
      const second = session.focusedTabId!;
      assert.deepEqual([how, shared], ['beside', null]);
      assert.deepEqual(windowOf(session, item), { ...windowOf(desk, item), tabIds: [item, second], activeTabId: second });
      assert.deepEqual(rects(session), rects(desk));
      const tab = findTab(session, second)!;
      assert.deepEqual([tab.typeId, tab.state, tab.title], ['editor', { item: 9 }, 'Nine']);
      assert.deepEqual(session.linkGroups, [{ ...desk.linkGroups[0]!, members: [LIST, item, second], shared: { item: 1, page: 9 } }]);
      assert.deepEqual(calls, [[{ item: 1, page: null }, false]], 'told that no tab of its type is open');
    }
  });

  test('openLinkedBeside does the same, and openListItem hands the types on', () => {
    const { desk, item } = pair();
    const second = { typeId: 'editor', alongside: ['viewer'] };
    const opened = openLinkedBeside(desk, args(9, second), TYPES);
    assert.deepEqual([windowOf(opened, item).tabIds, counts(opened)], [[item, opened.focusedTabId], [2, 3, 1]]);
    const { place: _place, ...rest } = args(9, second);
    const handed = openListItem(desk, { ...rest, plane: { width: 1300, height: 800 } }, TYPES);
    assert.deepEqual([windowOf(handed, item).tabIds, handed.linkGroups[0]!.members.length], [[item, handed.focusedTabId], 3]);
  });

  test('without the types named a list without room leaves it to the program, and one with room splits', () => {
    const { desk, item } = pair();
    for (const alongside of [undefined, [], ['nobody'], ['editor']]) {
      assert.equal(pressSecond(desk, 9, { alongside }).session, desk);
      const { how, session } = pressSecond(desk, 9, { alongside, place: HALF });
      assert.deepEqual([how, counts(session), windowOf(session, item).tabIds], ['beside', [3, 3, 1], [item]]);
    }
  });

  test('pressed again it is driven; the first kind, now behind it, comes forward', () => {
    const { desk, item } = pair();
    const both = pressSecond(desk, 9).session;
    const second = both.focusedTabId!;
    const listed = focusTab(both, { tabId: LIST });
    const again = pressSecond(listed, 8);
    assert.deepEqual([again.how, counts(again.session), again.session.focusedTabId], ['drive', [2, 3, 1], LIST]);
    const first = press(listed, 2, { alongside: ['editor'], place: null });
    assert.deepEqual([first.how, first.session.focusedTabId, front(first.session, second)], ['forward', item, item]);
  });

  test('a first kind hidden behind another tab still marks the side', () => {
    const { desk, item } = pair();
    const covered = focusTab(openTab(desk, { typeId: 'notes' }, TYPES), { tabId: LIST });
    assert.notEqual(front(covered, item), item);
    const { how, session } = pressSecond(covered, 9);
    assert.deepEqual([how, front(session, item), windowOf(session, item).tabIds.length], ['beside', session.focusedTabId, 3]);
  });

  test('of several sides, that of a tab in front, else of the first in the link', () => {
    const { desk, item } = pair();
    let two = splitWindowWithTab(desk, { windowId: windowOf(desk, item).id, direction: 'row', typeId: 'viewer' }, TYPES);
    const other = two.focusedTabId!;
    two = setTabLinkGroup(two, { tabId: other, groupId: 'beside-1' });
    const cover = (session: Desk, tabId: string) => openTab(session, { typeId: 'mail', windowId: windowOf(session, tabId).id }, TYPES);
    const sideOf = (session: Desk) => {
      const after = pressSecond(session, 9).session;
      return [item, other].find((id) => windowOf(after, id).tabIds.includes(after.focusedTabId!));
    };
    assert.equal(sideOf(two), item);
    const firstHidden = cover(two, item);
    assert.equal(sideOf(firstHidden), other);
    assert.equal(sideOf(openTab(firstHidden, { typeId: 'notes', windowId: windowOf(two, other).id }, TYPES)), item, 'both hidden');
  });

  test('a first kind in the list\'s own window, or in no link of the list\'s over the scope, is no side', () => {
    const { desk, item } = pair();
    const together = moveTab(desk, { tabId: item, toWindowId: windowOf(desk, LIST).id });
    const unlinked = setTabLinkGroup(desk, { tabId: item, groupId: null });
    const elsewhere = { ...desk, linkGroups: [{ ...desk.linkGroups[0]!, scope: 'else' }] };
    for (const session of [together, unlinked, elsewhere]) {
      assert.equal(pressSecond(session, 9).session, session);
      const split = pressSecond(session, 9, { place: HALF });
      assert.deepEqual([split.how, counts(split.session)[0]], ['beside', counts(session)[0]! + 1]);
      assert.deepEqual(windowOf(split.session, split.session.focusedTabId!).tabIds, [split.session.focusedTabId]);
    }
  });

  test('against the person\'s way, or on a collapsed desk, the session is left for the program', () => {
    const { desk } = pair();
    for (const extra of [{ beside: false }, { collapsed: true }]) {
      assert.deepEqual(pressSecond(desk, 9, { place: HALF, ...extra }), { how: 'tab', session: desk, shared: null });
      assert.equal(pressSecond(desk, 9, extra).session, desk);
    }
  });

  test('a link a person made has a side like any other, and is untouched against the person\'s way', () => {
    const { desk, item } = pair();
    let byHand = createLinkGroupWithTab(desk, { tabId: LIST, scope: 'reports', shared: { item: 1, page: null } });
    byHand = setTabLinkGroup(byHand, { tabId: item, groupId: 'lg-1' });
    const { how, session } = pressSecond(byHand, 9);
    assert.equal(how, 'beside');
    assert.deepEqual(session.linkGroups.map((group) => [group.id, group.name, group.members]), [['lg-1', 'Amber', [LIST, item, session.focusedTabId]]]);
    assert.equal(pressSecond(byHand, 9, { beside: false }).session, byHand);
  });

  test('a list opened again joins the link that holds the first kind, and the item opens at that side', () => {
    const { desk, item, list } = reopened();
    const { how, session } = pressSecond(desk, 9, { tabId: list });
    assert.equal(how, 'beside');
    assert.deepEqual(windowOf(session, item).tabIds, [item, session.focusedTabId]);
    assert.deepEqual(session.linkGroups, [{ ...desk.linkGroups[0]!, members: [item, list, session.focusedTabId], shared: { item: 9, page: null } }]);
    assert.equal(pressSecond(desk, 9, { tabId: list, beside: false }).session, desk);
  });

  test('opened again in the first kind\'s own window it joins only where there is room to split, and makes no second link', () => {
    const { desk, item } = pair();
    const closed = openTab(closeTab(desk, { tabId: LIST }), { typeId: 'reports' }, TYPES);
    const list = closed.focusedTabId!;
    assert.equal(windowOf(closed, list), windowOf(closed, item));
    assert.equal(pressSecond(closed, 9, { tabId: list }).session, closed);
    const { how, session } = pressSecond(closed, 9, { tabId: list, place: HALF });
    assert.deepEqual([how, counts(session)], ['beside', [2, 3, 1]]);
    assert.deepEqual(session.linkGroups[0]!.members, [item, list, session.focusedTabId]);
  });

  test('a single-instance second kind that is open elsewhere comes forward there and joins', () => {
    const { desk, item } = pair();
    const open = splitWindowWithTab(desk, { windowId: windowOf(desk, item).id, direction: 'row', typeId: 'notes' }, TYPES);
    const notes = open.focusedTabId!;
    const { how, session } = pressSecond(focusTab(open, { tabId: LIST }), 9, { typeId: 'notes' });
    assert.deepEqual([how, session.focusedTabId, session.tree], ['beside', notes, open.tree]);
    assert.deepEqual(session.linkGroups[0]!.members, [LIST, item, notes]);
  });

  test('a type nobody registered, and one that is the list itself, change nothing', () => {
    const { desk } = pair();
    for (const typeId of ['nobody', 'reports']) assert.deepEqual(pressSecond(desk, 9, { typeId }), { how: 'tab', session: desk, shared: null });
    const { desk: closed, list } = reopened();
    assert.equal(pressSecond(closed, 9, { tabId: list, typeId: 'nobody' }).session, closed, 'nor does the list join a link for it');
  });

  test('standingBesideLink prefers a link with the item\'s own type; among the others one in front, else the last made', () => {
    const { desk, item } = reopened();
    const own = windowOf(desk, item).id;
    let three = openTab(desk, { typeId: 'viewer', windowId: own }, TYPES);
    const other = three.focusedTabId!;
    three = openTab(three, { typeId: 'editor', windowId: own }, TYPES);
    const editor = three.focusedTabId!;
    const link = (number: number, member: string) => ({ ...desk.linkGroups[0]!, id: `beside-${number}`, members: [member] });
    const found = (session: Desk, linkGroups: Desk['linkGroups']) =>
      standingBesideLink({ ...session, linkGroups }, { name: 'Reports', scope: 'reports', typeId: 'editor', alongside: ['viewer'] })?.id;
    const inFront = focusTab(three, { tabId: item });
    assert.equal(found(inFront, [link(1, editor), link(2, item), link(3, other)]), 'beside-1');
    assert.equal(found(inFront, [link(2, item), link(3, other)]), 'beside-2');
    assert.equal(found(three, [link(2, item), link(3, other)]), 'beside-3');
    assert.equal(standingBesideLink({ ...three, linkGroups: [link(2, item)] }, { name: 'Reports', scope: 'reports', typeId: 'editor' }), null);
  });
});

describe('shareWith: lists that share one side', () => {
  const windowOf = (session: Desk, tabId: string) => windowHoldingTab(session.tree, tabId)!;
  const rects = (session: Desk) => layoutWindowTree(session.tree).windows.map((slot) => slot.rect);

  /** The pair, and a second list as a tab in front of the first list's window. */
  function twoLists(): { readonly desk: Desk; readonly item: string; readonly second: string } {
    const { desk, item } = pair();
    const next = openTab(desk, { typeId: 'mail', windowId: windowOf(desk, LIST).id }, TYPES);
    return { desk: next, item, second: next.focusedTabId! };
  }
  /** What a press on the second list says: its own name, scope and types, and no room for a split. */
  const ofSecond = (tabId: string, extra: Partial<PressListItemArgs<Item | null, Shared>> = {}) =>
    ({ tabId, scope: 'mail', name: 'Mail', place: null, shareWith: ['viewer'], ...extra });
  const pressSecond = (session: Desk, tabId: string, item: number, extra: Partial<PressListItemArgs<Item | null, Shared>> = {}) =>
    press(session, item, ofSecond(tabId, extra));
  /** That the press split the second list's window, the item alone in the new part. */
  function assertSplits(session: Desk, second: string, extra: Partial<PressListItemArgs<Item | null, Shared>> = {}): void {
    assert.equal(pressSecond(session, second, 9, extra).session, session, 'without room it is left to the program');
    const split = pressSecond(session, second, 9, { place: HALF, ...extra });
    assert.deepEqual([split.how, counts(split.session)[0]], ['beside', counts(session)[0]! + 1]);
    assert.deepEqual(windowOf(split.session, split.session.focusedTabId!).tabIds, [split.session.focusedTabId]);
  }

  test('the second list\'s item opens in the window of the first list\'s, in front, focused, under a link of its own', () => {
    const { desk, item, second } = twoLists();
    for (const place of [null, { direction: 'column', share: 1 / 4 } as const]) {
      const { how, session, shared } = pressSecond(desk, second, 9, { place, title: 'Nine' });
      const opened = session.focusedTabId!;
      assert.deepEqual([how, shared, counts(session)], ['beside', null, [2, 4, 2]]);
      assert.deepEqual(windowOf(session, item), { ...windowOf(desk, item), tabIds: [item, opened], activeTabId: opened });
      assert.deepEqual(rects(session), rects(desk), 'nothing is split or resized');
      const tab = findTab(session, opened)!;
      assert.deepEqual([tab.typeId, tab.state, tab.title], ['viewer', { item: 9 }, 'Nine']);
      const [first, own] = session.linkGroups;
      assert.equal(first, desk.linkGroups[0], 'the first list\'s link is untouched');
      assert.deepEqual([own!.id, own!.name, own!.scope, own!.members, own!.shared], ['beside-2', 'Mail', 'mail', [second, opened], { item: 9, page: null }]);
      assert.notEqual(own!.paletteIndex, first!.paletteIndex);
    }
  });

  test('openLinkedBeside does the same, and openListItem hands the types on', () => {
    const { desk, item, second } = twoLists();
    const opened = openLinkedBeside(desk, args(9, ofSecond(second)), TYPES);
    assert.deepEqual([windowOf(opened, item).tabIds, counts(opened)], [[item, opened.focusedTabId], [2, 4, 2]]);
    const { place: _place, ...rest } = args(9, ofSecond(second));
    for (const width of [600, 4000]) {
      const handed = openListItem(desk, { ...rest, plane: { width, height: 500 } }, TYPES);
      assert.deepEqual([windowOf(handed, item).tabIds, handed.linkGroups[1]!.members], [[item, handed.focusedTabId], [second, handed.focusedTabId]]);
    }
  });

  test('afterwards each list drives its own tab, the one behind coming forward', () => {
    const { desk, item, second } = twoLists();
    const both = pressSecond(desk, second, 9).session;
    const opened = both.focusedTabId!;
    const again = pressSecond(focusTab(both, { tabId: second }), second, 8);
    assert.deepEqual([again.how, counts(again.session), again.session.focusedTabId], ['drive', [2, 4, 2], second]);
    assert.deepEqual(again.session.linkGroups.map((group) => group.shared.item), [1, 8]);
    const first = press(focusTab(again.session, { tabId: LIST }), 2, { shareWith: ['viewer'] });
    assert.deepEqual([first.how, first.session.focusedTabId, front(first.session, opened)], ['forward', item, item]);
    assert.deepEqual(first.session.linkGroups.map((group) => group.shared.item), [2, 8]);
    assert.equal(pressSecond(first.session, second, 7).how, 'forward');
  });

  test('a list whose item was closed opens the next at the shared side, in the link it kept', () => {
    const { desk, item, second } = twoLists();
    const both = pressSecond(desk, second, 9).session;
    const closed = closeTab(both, { tabId: both.focusedTabId! });
    const { how, session } = pressSecond(closed, second, 8);
    assert.deepEqual([how, counts(session), windowOf(session, item).tabIds], ['beside', [2, 4, 2], [item, session.focusedTabId]]);
    assert.deepEqual([session.linkGroups[1]!.id, session.linkGroups[1]!.members], ['beside-2', [second, session.focusedTabId]]);
  });

  test('without the types named, or with others, the list\'s window splits as it did', () => {
    const { desk, second } = twoLists();
    for (const shareWith of [undefined, [], ['editor'], ['nobody']]) assertSplits(desk, second, { shareWith });
  });

  test('a tab in the list\'s own window, in no link, or in a link a person made is no side', () => {
    const { desk, item, second } = twoLists();
    const together = moveTab(desk, { tabId: item, toWindowId: windowOf(desk, second).id });
    const unlinked = setTabLinkGroup(desk, { tabId: item, groupId: null });
    const byHand = setTabLinkGroup(
      createLinkGroupWithTab(desk, { tabId: LIST, scope: 'reports', shared: { item: 1, page: null } }),
      { tabId: item, groupId: 'lg-1' },
    );
    assert.deepEqual(byHand.linkGroups.map((group) => group.id), ['lg-1']);
    for (const session of [together, unlinked, byHand]) assertSplits(session, second);
  });

  test('a link the list itself is in is not another list\'s, over whatever it is', () => {
    const { desk, second } = twoLists();
    assertSplits(setTabLinkGroup(desk, { tabId: second, groupId: 'beside-1' }), second);
    const { desk: alone } = pair();
    assertSplits(alone, LIST, { scope: 'reports', typeId: 'editor' });
  });

  test('of several windows, that of a tab in front, the link made last before the others; else the first of the link made last', () => {
    const { desk, item, second } = twoLists();
    let three = splitWindowWithTab(desk, { windowId: windowOf(desk, item).id, direction: 'row', typeId: 'viewer' }, TYPES);
    const later = three.focusedTabId!;
    three = splitWindowWithTab(three, { windowId: windowOf(three, later).id, direction: 'row', typeId: 'viewer' }, TYPES);
    const last = three.focusedTabId!;
    three = { ...three, linkGroups: [desk.linkGroups[0]!, { ...desk.linkGroups[0]!, id: 'beside-2', name: 'Notes', members: [later, last] }] };
    const cover = (session: Desk, tabId: string, typeId: string) => openTab(session, { typeId, windowId: windowOf(session, tabId).id }, TYPES);
    const sideOf = (session: Desk) => {
      const after = pressSecond(session, second, 9).session;
      return [item, later, last].find((id) => windowOf(after, id).tabIds.includes(after.focusedTabId!));
    };
    assert.equal(sideOf(three), later, 'all in front');
    const laterHidden = cover(three, later, 'notes');
    assert.equal(sideOf(laterHidden), last);
    const bothHidden = cover(laterHidden, last, 'tasks');
    assert.equal(sideOf(bothHidden), item, 'the one in front, though its link is older');
    assert.equal(sideOf(cover(bothHidden, item, 'calendar')), later, 'all hidden');
  });

  test('the side of the list\'s own other kind comes before another list\'s', () => {
    const { desk, item, second } = twoLists();
    const own = pressSecond(desk, second, 9, { shareWith: [], place: HALF }).session;
    const side = own.focusedTabId!;
    assert.notEqual(windowOf(own, side), windowOf(own, item));
    const hidden = openTab(own, { typeId: 'notes', windowId: windowOf(own, side).id }, TYPES);
    const { how, session } = pressSecond(hidden, second, 7, { typeId: 'editor', alongside: ['viewer'], shareWith: ['viewer', 'editor'] });
    assert.equal(how, 'beside');
    assert.ok(windowOf(session, side).tabIds.includes(session.focusedTabId!), 'though it is hidden and the other in front');
    assert.deepEqual(session.linkGroups[1]!.members, [second, side, session.focusedTabId]);
  });

  test('a list opened again joins its own link before it looks for another\'s side', () => {
    const { desk, item, list } = reopened();
    const joined = press(desk, 5, { tabId: list, shareWith: ['viewer'], place: null });
    assert.deepEqual([joined.how, joined.session.linkGroups.length, joined.session.linkGroups[0]!.members], ['join', 1, [item, list]]);
  });

  test('against the person\'s way, or on a collapsed desk, the session is left for the program', () => {
    const { desk, second } = twoLists();
    for (const extra of [{ beside: false }, { collapsed: true }]) {
      for (const place of [null, HALF]) assert.deepEqual(pressSecond(desk, second, 9, { place, ...extra }), { how: 'tab', session: desk, shared: null });
    }
  });

  test('a single-instance item open elsewhere comes forward there and joins the list', () => {
    const { desk, item, second } = twoLists();
    const third = splitWindowWithTab(desk, { windowId: windowOf(desk, item).id, direction: 'column', typeId: 'calendar' }, TYPES);
    const calendar = third.focusedTabId!;
    const { how, session } = pressSecond(focusTab(third, { tabId: second }), second, 9, { typeId: 'calendar' });
    assert.deepEqual([how, session.focusedTabId, counts(session)], ['beside', calendar, [3, 4, 2]]);
    assert.deepEqual(windowOf(session, item).tabIds, [item]);
    assert.deepEqual(session.linkGroups[1]!.members, [second, calendar]);
  });

  test('the stored session gains no field', () => {
    const { desk, second } = twoLists();
    const shape = (value: unknown): readonly string[] => [...new Set([...JSON.stringify(value).matchAll(/"(\w+)":/g)].map((match) => match[1]!))].sort();
    const split = pressSecond(desk, second, 9, { shareWith: undefined, place: HALF }).session;
    assert.deepEqual(shape(pressSecond(desk, second, 9).session), shape(split));
  });
});

describe('a link over nothing in particular, its scope left out', () => {
  const { scope: _scope, ...unscoped } = args(1);

  test('openLinkedBeside makes one, named or not, that a stored desk is read back with', () => {
    for (const name of ['Reports', null]) {
      const desk = openLinkedBeside(withList(), { ...unscoped, name }, TYPES);
      assert.equal(desk.linkGroups[0]!.scope, null);
      assert.deepEqual(decodeSession(encodeSession(desk)), desk);
      assert.deepEqual(counts(openLinkedBeside(desk, { ...unscoped, name }, TYPES)), [2, 2, 1], 'and splits no more');
    }
  });

  test('pressListItem drives it, named or not', () => {
    for (const name of ['Reports', null]) {
      const desk = focusTab(pressListItem(withList(), { ...unscoped, name }, TYPES).session, { tabId: LIST });
      const again = pressListItem(desk, { ...unscoped, name, shared: () => ({ item: 2, page: null }) }, TYPES);
      assert.deepEqual([again.how, counts(again.session)], ['drive', [2, 2, 1]]);
    }
  });

  test('standingBesideLink finds it', () => {
    const desk = openLinkedBeside(withList(), unscoped, TYPES);
    assert.equal(standingBesideLink(desk, { name: 'Reports', typeId: 'viewer' })?.id, 'beside-1');
  });
});

describe('openListItem', () => {
  const open = (session: Desk, item: number, width: number, extra: object = {}): Desk => {
    const { place: _place, ...rest } = args(item);
    return openListItem(session, { ...rest, plane: { width, height: 800 }, ...extra }, TYPES);
  };

  test('the item opens beside the list where the plane has room, in the steps given', () => {
    assert.deepEqual(open(withList(), 1, 1800), press(withList(), 1, { place: { direction: 'row', share: 1 / 3, kind: 'follow' } }).session);
    assert.equal(listWindows(open(withList(), 1, 900, { steps: [{ from: 900, share: 0.5 }] }).tree).length, 2);
  });

  test('without room it is a tab of the list\'s window, linked to nothing', () => {
    const alone = withList();
    const desk = splitWindowWithTab(alone, { windowId: listWindows(alone.tree)[0]!.id, direction: 'row', typeId: 'notes' }, TYPES);
    const next = open(desk, 4, 2000);
    assert.deepEqual(windowHoldingTab(next.tree, LIST)!.tabIds, [LIST, next.focusedTabId!], 'not the focused window');
    assert.deepEqual(findTab(next, next.focusedTabId!)!.state, { item: 4 });
    assert.deepEqual(next.linkGroups, []);
  });

  test('a stacked desk opens it below, and the next press finds it there', () => {
    const narrow = { plane: { width: 460, height: 800 }, steps: [{ from: 400, share: 0.4 }], stacked: true };
    const desk = open(withList(), 1, 0, narrow);
    const { split, side } = parentSplit(desk.tree, windowHoldingTab(desk.tree, desk.focusedTabId!)!.id)!;
    assert.deepEqual([split.direction, split.ratio, side], ['row', 0.6, 'second']);
    const again = open(focusTab(desk, { tabId: LIST }), 2, 0, narrow);
    assert.equal(listWindows(again.tree).length, 2);
    assert.deepEqual([again.linkGroups[0]!.shared, again.focusedTabId], [{ item: 2, page: null }, LIST]);
    // Another kind of the list's items stands in that window, which needs no room of its own.
    const other = open(focusTab(again, { tabId: LIST }), 3, 0, { ...narrow, plane: { width: 460, height: 500 }, typeId: 'notes', alongside: ['viewer'] });
    assert.deepEqual([listWindows(other.tree).length, windowHoldingTab(other.tree, other.focusedTabId!)!.tabIds.length], [2, 2]);
    assert.equal(listWindows(open(withList(), 1, 0, { ...narrow, plane: { width: 460, height: 390 } }).tree).length, 1, 'under the floor: a tab');
  });

  test('a list that is not open is a no-op', () => {
    const desk = withList();
    assert.equal(open(desk, 1, 5000, { tabId: 'tab-404' }), desk);
  });
});

describe('the stored session', () => {
  test('holds the pair in the fields every session has, and comes back as it was', () => {
    const { desk } = pair();
    const plain = createLinkGroupWithTab(withList(), { tabId: 'tab-1', scope: null, shared: { item: 0, page: null } });
    assert.deepEqual(Object.keys(desk).sort(), Object.keys(plain).sort());
    assert.deepEqual(Object.keys(desk.linkGroups[0]!).sort(), Object.keys(plain.linkGroups[0]!).sort());
    assert.deepEqual(decodeSession(encodeSession(desk)), desk);
  });
});
