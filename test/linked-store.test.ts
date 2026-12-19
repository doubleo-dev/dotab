/**
 * The linked store (`src/react/linkedStore.ts`): what the tabs of a link group share for the life
 * of the page, keyed by a channel (a group's id) and a name the surfaces choose. Plain TypeScript
 * with no React, exercised directly.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { createLinkedStore } from '../src/react/linkedStore.ts';

describe('values by channel and key', () => {
  test('a value never set is undefined, on a channel never used and on a key never set', () => {
    const store = createLinkedStore();
    assert.equal(store.get('lg-1', 'scrollTop'), undefined);
    store.set('lg-1', 'scrollTop', 120);
    assert.equal(store.get('lg-1', 'zoom'), undefined);
    assert.equal(store.get('lg-2', 'scrollTop'), undefined);
  });

  test('a value set is the value got, under its own channel and key alone', () => {
    const store = createLinkedStore();
    const columns = { widths: [120, 80] };
    store.set('lg-1', 'scrollTop', 120);
    store.set('lg-1', 'columns', columns);
    store.set('lg-2', 'scrollTop', 640);
    assert.equal(store.get('lg-1', 'scrollTop'), 120);
    assert.equal(store.get('lg-1', 'columns'), columns, 'the very value, not a copy');
    assert.equal(store.get('lg-2', 'scrollTop'), 640);
    store.set('lg-1', 'scrollTop', 200);
    assert.equal(store.get('lg-1', 'scrollTop'), 200);
    assert.equal(store.get('lg-2', 'scrollTop'), 640);
  });

  test('two stores are independent', () => {
    const first = createLinkedStore();
    const second = createLinkedStore();
    first.set('lg-1', 'zoom', 2);
    assert.equal(second.get('lg-1', 'zoom'), undefined);
  });
});

describe('listeners', () => {
  test('a listener is called after every change, with the new value already held', () => {
    const store = createLinkedStore();
    const seen: unknown[][] = [];
    store.subscribe(() => { seen.push([store.get('lg-1', 'zoom'), store.get('lg-2', 'zoom')]); });
    store.set('lg-1', 'zoom', 1);
    store.set('lg-1', 'zoom', 2);
    store.set('lg-2', 'zoom', 1);
    assert.deepEqual(seen, [[1, undefined], [2, undefined], [2, 1]]);
  });

  test('a value the key already holds, by Object.is, is no change and calls no one', () => {
    const store = createLinkedStore();
    let calls = 0;
    store.subscribe(() => { calls += 1; });
    const columns = { widths: [120] };
    store.set('lg-1', 'columns', columns);
    store.set('lg-1', 'columns', columns);
    store.set('lg-1', 'ratio', Number.NaN);
    store.set('lg-1', 'ratio', Number.NaN);
    assert.equal(calls, 2);
  });

  test('a value equal in shape but another object, or 0 after -0, is a change: the comparison is Object.is', () => {
    const store = createLinkedStore();
    let calls = 0;
    store.subscribe(() => { calls += 1; });
    store.set('lg-1', 'columns', { widths: [120] });
    store.set('lg-1', 'columns', { widths: [120] });
    store.set('lg-1', 'offset', -0);
    store.set('lg-1', 'offset', 0);
    assert.equal(calls, 4);
  });

  test('every listener is called, and one that unsubscribed is called no more', () => {
    const store = createLinkedStore();
    let a = 0;
    let b = 0;
    const leaveA = store.subscribe(() => { a += 1; });
    store.subscribe(() => { b += 1; });
    store.set('lg-1', 'zoom', 1);
    leaveA();
    store.set('lg-1', 'zoom', 2);
    assert.deepEqual([a, b], [1, 2]);
  });

  test('a listener may unsubscribe itself while being called', () => {
    const store = createLinkedStore();
    const calls: string[] = [];
    const leave = store.subscribe(() => {
      calls.push('first');
      leave();
    });
    store.subscribe(() => { calls.push('second'); });
    store.set('lg-1', 'zoom', 1);
    store.set('lg-1', 'zoom', 2);
    assert.deepEqual(calls, ['first', 'second', 'second']);
  });

  test('a listener subscribed while a change is being told is told of the next change, not of that one', () => {
    const store = createLinkedStore();
    const calls: string[] = [];
    let joined = false;
    store.subscribe(() => {
      calls.push('first');
      if (!joined) {
        joined = true;
        store.subscribe(() => { calls.push('late'); });
      }
    });
    store.set('lg-1', 'zoom', 1);
    assert.deepEqual(calls, ['first']);
    store.set('lg-1', 'zoom', 2);
    assert.deepEqual(calls, ['first', 'first', 'late']);
  });
});

describe('retain', () => {
  test('every channel but those kept is forgotten; the kept keep every value', () => {
    const store = createLinkedStore();
    store.set('lg-1', 'scrollTop', 120);
    store.set('lg-1', 'zoom', 2);
    store.set('lg-2', 'scrollTop', 640);
    store.set('lg-3', 'zoom', 3);
    store.retain(new Set(['lg-1', 'lg-9']));
    assert.equal(store.get('lg-1', 'scrollTop'), 120);
    assert.equal(store.get('lg-1', 'zoom'), 2);
    assert.equal(store.get('lg-2', 'scrollTop'), undefined);
    assert.equal(store.get('lg-3', 'zoom'), undefined);
  });

  test('a forgotten channel starts afresh: setting its old value again is a change', () => {
    const store = createLinkedStore();
    store.set('lg-2', 'scrollTop', 640);
    store.retain(new Set());
    let calls = 0;
    store.subscribe(() => { calls += 1; });
    store.set('lg-2', 'scrollTop', 640);
    assert.equal(calls, 1);
    assert.equal(store.get('lg-2', 'scrollTop'), 640);
  });
});
