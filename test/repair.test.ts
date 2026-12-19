/**
 * The repair of a session that came from storage, where it reaches ids: two windows, or a window
 * and a split, under one id; two link groups under one id; a tab in two groups; a member listed
 * twice. An operation on such a session loses things (closing "the" window closes both), so the
 * decoder never hands one out.
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';

import { driveLinkGroup, linkGroupOf } from '../src/core/linkGroups.ts';
import { decodeSession } from '../src/core/persistence.ts';
import { closeWindow, repairSession, resetTabIdCounterForTests, type LinkGroup, type Session, type TabRecord } from '../src/core/session.ts';
import {
  layoutWindowTree,
  listWindows,
  repairNodeIds,
  resetWindowIdCounterForTests,
  type WindowLeaf,
  type WindowNode,
} from '../src/core/windowTree.ts';

const leaf = (id: string, tabIds: readonly string[]): WindowLeaf => ({ type: 'leaf', id, tabIds, activeTabId: tabIds[0] ?? null });
const split = (id: string, first: WindowNode, second: WindowNode): WindowNode => ({ type: 'split', id, direction: 'row', ratio: 0.5, first, second });
const tab = (id: string): TabRecord<null> => ({ id, typeId: 'viewer', title: null, state: null });
const group = (id: string, members: readonly string[], at = 0): LinkGroup<{ at: number }> => ({ id, name: id, paletteIndex: 0, scope: null, members, shared: { at } });

function session(tree: WindowNode, tabIds: readonly string[], linkGroups: readonly LinkGroup<{ at: number }>[] = []): Session<null, { at: number }> {
  return { version: 1, tree, tabs: tabIds.map(tab), linkGroups, focusedTabId: tabIds[0] ?? null };
}

function nodeIds(node: WindowNode): string[] {
  return node.type === 'leaf' ? [node.id] : [node.id, ...nodeIds(node.first), ...nodeIds(node.second)];
}

beforeEach(() => {
  resetWindowIdCounterForTests();
  resetTabIdCounterForTests();
});

describe('repairNodeIds', () => {
  test('a tree whose ids all differ is the same tree', () => {
    const tree = split('split-1', leaf('window-1', ['a']), leaf('window-2', ['b']));
    assert.equal(repairNodeIds(tree), tree);
    const one = leaf('window-9', []);
    assert.equal(repairNodeIds(one), one);
  });

  test('of two windows under one id the first in document order keeps it, and the other is given one no node has', () => {
    const tree = split('split-1', leaf('w', ['a']), leaf('w', ['b']));
    const repaired = repairNodeIds(tree);
    const windows = listWindows(repaired);
    assert.equal(windows[0]!.id, 'w');
    assert.notEqual(windows[1]!.id, 'w');
    assert.deepEqual(windows.map((window) => window.tabIds), [['a'], ['b']], 'each keeps its own tabs');
    assert.equal(new Set(nodeIds(repaired)).size, 3);
    assert.equal((repaired as { first: WindowNode }).first, (tree as { first: WindowNode }).first, 'the window that keeps its id is the same object');
  });

  test('a fresh id is minted clear of ids the counter would give next', () => {
    // The restarted counter would mint window-1 first: both are taken further on in the tree.
    const tree = split('split-1', split('split-2', leaf('w', ['a']), leaf('w', ['b'])), split('split-3', leaf('window-1', ['c']), leaf('window-2', ['d'])));
    const ids = nodeIds(repairNodeIds(tree));
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.includes('window-1') && ids.includes('window-2') && ids.includes('w'));
  });

  test('a window under the id of a split above it is given another, and so is a split under the id of an earlier one', () => {
    const shared = split('x', leaf('x', ['a']), split('x', leaf('window-7', ['b']), leaf('window-8', ['c'])));
    const repaired = repairNodeIds(shared);
    const ids = nodeIds(repaired);
    assert.equal(new Set(ids).size, 5);
    assert.equal(repaired.id, 'x', 'the first node in document order keeps the id');
    assert.equal(layoutWindowTree(repaired).splits.length, 2);
    assert.equal(new Set(layoutWindowTree(repaired).splits.map((slot) => slot.id)).size, 2);
  });
});

describe('repairSession, where it reaches ids', () => {
  test('two windows under one id: closing one afterwards closes that one alone', () => {
    const broken = session(split('split-1', leaf('w', ['a']), leaf('w', ['b'])), ['a', 'b']);
    // What the fault costs, shown on the session as stored: both windows go, and b with no window.
    assert.equal(listWindows(closeWindow(broken, { windowId: 'w' }).tree).length, 1);
    assert.deepEqual(closeWindow(broken, { windowId: 'w' }).tabs.map((record) => record.id), ['b']);

    const repaired = repairSession(broken);
    const [first, second] = listWindows(repaired.tree);
    assert.notEqual(first!.id, second!.id);
    const closed = closeWindow(repaired, { windowId: first!.id });
    assert.deepEqual(listWindows(closed.tree).map((window) => window.tabIds), [['b']]);
    assert.deepEqual(closed.tabs.map((record) => record.id), ['b']);
  });

  test('two groups under one id: the later one is given the next free id, and each then drives itself alone', () => {
    const broken = session(split('split-1', leaf('window-1', ['a']), leaf('window-2', ['b'])), ['a', 'b'], [group('lg-1', ['a'], 1), group('lg-1', ['b'], 2), group('lg-2', [], 0)]);
    const repaired = repairSession(broken);
    assert.deepEqual(repaired.linkGroups.map((held) => held.id), ['lg-1', 'lg-3'], 'lg-2 was taken, though its group was empty and is pruned');
    assert.equal(repaired.linkGroups[0], broken.linkGroups[0], 'the group that keeps its id is the same object');
    const driven = driveLinkGroup(repaired, { tabId: 'a', shared: { at: 9 } });
    assert.deepEqual(driven.linkGroups.map((held) => [held.members, held.shared.at]), [[['a'], 9], [['b'], 2]]);
    assert.equal(linkGroupOf(driven, 'b')!.id, 'lg-3');
  });

  test('a tab in two groups stays in the first that lists it, and a group that only held it is pruned', () => {
    const broken = session(leaf('window-1', ['a', 'b']), ['a', 'b'], [group('lg-1', ['a', 'b']), group('lg-2', ['b']), group('lg-3', ['b', 'a'])]);
    const repaired = repairSession(broken);
    assert.deepEqual(repaired.linkGroups.map((held) => [held.id, held.members]), [['lg-1', ['a', 'b']]]);
  });

  test('a member listed twice is listed once, in its first place', () => {
    const broken = session(leaf('window-1', ['a', 'b']), ['a', 'b'], [group('lg-1', ['a', 'b', 'a', 'b', 'a'])]);
    assert.deepEqual(repairSession(broken).linkGroups[0]!.members, ['a', 'b']);
  });

  test('a session sound in all of this is the same session', () => {
    const sound = session(split('split-1', leaf('window-1', ['a']), leaf('window-2', ['b'])), ['a', 'b'], [group('lg-1', ['a', 'b']), group('legacy-A', [], 0)].slice(0, 1));
    assert.equal(repairSession(sound), sound);
  });

  test('the decoder hands out the repaired session', () => {
    const broken = session(split('split-1', leaf('w', ['a']), leaf('w', ['b'])), ['a', 'b'], [group('lg-1', ['a']), group('lg-1', ['b'])]);
    const decoded = decodeSession<null, { at: number }>(JSON.stringify(broken))!;
    assert.equal(new Set(nodeIds(decoded.tree)).size, 3);
    assert.equal(new Set(decoded.linkGroups.map((held) => held.id)).size, 2);
  });
});
