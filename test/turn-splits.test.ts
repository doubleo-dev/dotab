import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { besidePlaceIn, openListItem, openLinkedBeside } from '../src/core/beside.ts';
import { stackTree } from '../src/core/collapse.ts';
import { decodeSession, encodeSession } from '../src/core/persistence.ts';
import {
  createDefaultSession, lookupTabTypes, moveTabIntoSplit, openTab, splitWindowEmpty, splitWindowWithTab, turnSplits, type Session,
} from '../src/core/session.ts';
import { followShape, followsShape, listWindows, TURN_MARGIN, type SplitDirection, type WindowNode, type WindowSplit } from '../src/core/windowTree.ts';

const TYPES = lookupTabTypes([{ id: 'list', multiInstance: true }, { id: 'item', multiInstance: true }]);
const STEPS = [{ from: 440, share: 0.5 }];
const leaf = (id: string): WindowNode => ({ type: 'leaf', id, tabIds: [id], activeTabId: id });
const split = (id: string, direction: SplitDirection, first: WindowNode, second: WindowNode, ratio = 0.5): WindowSplit => ({ type: 'split', id, direction, ratio, first, second });
const directions = (node: WindowNode): readonly SplitDirection[] => (node.type === 'leaf' ? [] : [node.direction, ...directions(node.first), ...directions(node.second)]);

const withList = () => openTab(createDefaultSession(), { typeId: 'list' }, TYPES);
/** An item pressed in the list of a desk of that size, as the desk itself opens it. */
function pressed(plane: { width: number; height: number }, stacked: boolean): Session {
  const session = withList();
  return openListItem(session, { tabId: session.focusedTabId!, typeId: 'item', shared: () => null, name: 'Orders', plane, steps: STEPS, stacked }, TYPES);
}

describe('a division that follows the shape of its room', () => {
  test('made below on a stacked desk, it stays below on a wider one still taller than wide', () => {
    let desk = turnSplits(pressed({ width: 720, height: 1012 }, true), { plane: { width: 720, height: 1012 }, stacked: true });
    desk = turnSplits(desk, { plane: { width: 806, height: 1138 } });
    assert.deepEqual(directions(desk.tree), ['column']);
    assert.equal(turnSplits(desk, { plane: { width: 806, height: 1138 } }), desk, 'nothing more to turn');
    assert.deepEqual(directions(turnSplits(desk, { plane: { width: 1138, height: 806 } }).tree), ['row'], 'turned with the screen');
  });

  test('however it was made, no size of a desk turns it but one whose shape has changed sides', () => {
    for (const height of [700, 1100, 1700]) {
      for (const start of [320, 720, 1920]) {
        const stacks = (width: number) => (width <= 767 && height + 48 >= width) || width < 600;
        let desk = pressed({ width: start, height }, stacks(start));
        const widths = [...Array(33).keys()].map((step) => 320 + 50 * step);
        for (const width of [start, ...widths, ...widths.toReversed()]) {
          const before = directions(desk.tree)[0];
          desk = turnSplits(desk, { plane: { width, height }, stacked: stacks(width) });
          const after = directions(desk.tree)[0]!;
          if (stacks(width) || height > width * TURN_MARGIN) assert.equal(after, 'column', `${width} by ${height}`);
          else if (width > height * TURN_MARGIN) assert.equal(after, 'row', `${width} by ${height}`);
          else assert.equal(after, before, `nearly square: ${width} by ${height}`);
        }
      }
    }
  });

  test('one a person made keeps its direction, by whichever operation', () => {
    const list = withList();
    const windowId = listWindows(list.tree)[0]!.id;
    const two = openTab(list, { typeId: 'item' }, TYPES);
    for (const direction of ['row', 'column'] as const) {
      for (const made of [
        splitWindowEmpty(list, { windowId, direction }),
        splitWindowWithTab(list, { windowId, direction, typeId: 'item' }, TYPES),
        moveTabIntoSplit(two, { tabId: two.focusedTabId!, windowId, direction, placement: 'after' }),
        openLinkedBeside(list, { tabId: list.focusedTabId!, typeId: 'item', shared: () => null, place: { direction, share: 0.5 } }, TYPES),
      ]) {
        for (const plane of [{ width: 400, height: 1600 }, { width: 1600, height: 400 }]) assert.equal(turnSplits(made, { plane }), made);
        assert.equal(turnSplits(made, { plane: { width: 400, height: 800 }, stacked: true }), made);
      }
    }
  });

  test('a program has its own place follow by saying so', () => {
    const list = withList();
    const desk = openLinkedBeside(list, { tabId: list.focusedTabId!, typeId: 'item', shared: () => null, place: { direction: 'row', share: 0.5, kind: 'follow' } }, TYPES);
    assert.deepEqual(directions(turnSplits(desk, { plane: { width: 400, height: 1600 } }).tree), ['column']);
  });

  test('nearly square room turns nothing: a tenth more, and no less, does', () => {
    const at = (desk: Session, height: number) => turnSplits(desk, { plane: { width: 1000, height } });
    const down = pressed({ width: 1000, height: 1400 }, false);
    assert.deepEqual([1099, 1000, 950, 910, 909, 950, 1000, 1099, 1101].reduce<{ desk: Session; seen: string[] }>(({ desk, seen }, height) => {
      const next = at(desk, height);
      return { desk: next, seen: [...seen, `${height} ${directions(next.tree)[0]}`] };
    }, { desk: down, seen: [] }).seen, [
      '1099 column', '1000 column', '950 column', '910 column', '909 row', '950 row', '1000 row', '1099 row', '1101 column',
    ]);
  });

  test('made with no place it is the right half, and stays there', () => {
    const list = withList();
    const desk = openLinkedBeside(list, { tabId: list.focusedTabId!, typeId: 'item', shared: () => null }, TYPES);
    assert.equal(turnSplits(desk, { plane: { width: 400, height: 1600 } }), desk);
  });

  test('a split a person makes on a stacked desk names no side and follows', () => {
    const list = withList();
    const desk = splitWindowEmpty(list, { windowId: listWindows(list.tree)[0]!.id, direction: 'row', kind: 'follow' });
    assert.deepEqual(directions(turnSplits(desk, { plane: { width: 800, height: 1200 } }).tree), ['column']);
  });

  test('each goes by its own room, the outer ones turned first, ids and ratios kept', () => {
    const tree = split('follow-1', 'row', leaf('a'), split('held-2', 'row', leaf('b'), split('follow-3', 'row', leaf('c'), leaf('d'))), 0.4);
    const tall = followShape(tree, { width: 1000, height: 1500 });
    // Below 40% of the height: 1,000 by 900, of which half the width is 500 by 900.
    assert.deepEqual(directions(tall), ['column', 'row', 'column']);
    assert.deepEqual([tall.id, (tall as WindowSplit).ratio, (tall as WindowSplit).first], ['follow-1', 0.4, tree.first]);
    assert.deepEqual(directions(followShape(tree, { width: 1500, height: 300 })), ['row', 'row', 'row']);
    assert.deepEqual(directions(stackTree(tall)), ['column', 'column', 'column']);
  });

  test('a plane without a size turns nothing', () => {
    const tree = split('follow-1', 'row', leaf('a'), leaf('b'));
    for (const plane of [{ width: 0, height: 0 }, { width: 0, height: 900 }, { width: NaN, height: 900 }]) assert.equal(followShape(tree, plane), tree);
  });

  test('the next place beside is read off the desk as it was turned', () => {
    const desk = turnSplits(pressed({ width: 1200, height: 900 }, false), { plane: { width: 900, height: 1200 } });
    assert.deepEqual(besidePlaceIn(desk, 'tab-404', { width: 900, height: 1200 }, STEPS), null);
    const list = desk.linkGroups[0]!.members[0]!;
    assert.deepEqual(besidePlaceIn(desk, list, { width: 900, height: 1200 }, STEPS), { direction: 'row', share: 0.5, kind: 'follow' }, '900 by 600');
  });
});

/** Text as dotab 4.3.0 stored it: an item pressed on a stacked desk. */
const STORED_4_3_0 = '{"version":1,"tree":{"type":"split","id":"split-3","direction":"row","ratio":0.5,"first":{"type":"leaf","id":"window-1","tabIds":["tab-1"],"activeTabId":"tab-1"},"second":{"type":"leaf","id":"window-4","tabIds":["tab-2"],"activeTabId":"tab-2"}},"tabs":[{"id":"tab-1","typeId":"list","title":null,"state":null},{"id":"tab-2","typeId":"item","title":null,"state":null}],"linkGroups":[{"id":"beside-1","name":"Orders","paletteIndex":7,"scope":null,"members":["tab-1","tab-2"],"shared":null}],"focusedTabId":"tab-2"}';

describe('the stored desk', () => {
  test('one of 4.3.0 opens with the division of its list and item following, and that alone', () => {
    const desk = decodeSession(STORED_4_3_0)!;
    assert.equal(followsShape(desk.tree as WindowSplit), true);
    assert.deepEqual(directions(turnSplits(desk, { plane: { width: 806, height: 1138 } }).tree), ['column']);
    assert.deepEqual({ ...desk, tree: { ...desk.tree, id: 'split-3' } }, JSON.parse(STORED_4_3_0), 'the rest as it was');
    const byHand = STORED_4_3_0.replace('beside-1', 'lg-1');
    assert.deepEqual(decodeSession(byHand), JSON.parse(byHand), 'a link a person made says nothing of the division');
  });

  test('one a person dragged below its list in 4.3.0 keeps its direction, as one made now does', () => {
    const below = STORED_4_3_0.replace('"direction":"row"', '"direction":"column"');
    const desk = decodeSession(below)!;
    assert.deepEqual(desk, JSON.parse(below));
    assert.equal(turnSplits(desk, { plane: { width: 1416, height: 800 } }), desk);
  });

  test('the mark is in the id alone: the fields are those of 4.3.0', () => {
    const earlier = JSON.parse(STORED_4_3_0);
    const desk = JSON.parse(encodeSession(pressed({ width: 720, height: 1012 }, true)));
    assert.deepEqual(Object.keys(desk), Object.keys(earlier));
    assert.deepEqual(Object.keys(desk.tree).sort(), Object.keys(earlier.tree).sort());
    assert.match(desk.tree.id, /^follow-\d+$/);
    const again = decodeSession(JSON.stringify(desk))!;
    assert.deepEqual(again, desk);
  });

  test('a division a person made between a list and its item keeps its direction over a reload', () => {
    const desk = pressed({ width: 1200, height: 900 }, false);
    const [listWindow] = listWindows(desk.tree);
    const moved = moveTabIntoSplit(desk, { tabId: desk.focusedTabId!, windowId: listWindow!.id, direction: 'column', placement: 'after' });
    const again = decodeSession(encodeSession(moved))!;
    assert.equal(turnSplits(again, { plane: { width: 1600, height: 500 } }), again);
  });
});
