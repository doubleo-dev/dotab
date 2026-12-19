/**
 * Structural equality over plain data (`src/core/equality.ts`): the no-op guard of the session
 * operations. Plain objects and arrays compare member by member, whatever the order of an object's
 * keys; everything else by `Object.is`; a key holding `undefined` counts as absent.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { sameValue } from '../src/core/equality.ts';

/** Both orders: the relation is the same whichever value comes first. */
function same(a: unknown, b: unknown): boolean {
  const forward = sameValue(a, b);
  assert.equal(sameValue(b, a), forward, 'sameValue answers the same whichever value comes first');
  return forward;
}

describe('primitives compare by Object.is', () => {
  test('equal primitives are the same value, different ones are not', () => {
    assert.equal(same(1, 1), true);
    assert.equal(same('a', 'a'), true);
    assert.equal(same(true, true), true);
    assert.equal(same(null, null), true);
    assert.equal(same(undefined, undefined), true);
    assert.equal(same(1, 2), false);
    assert.equal(same('1', 1), false);
    assert.equal(same(true, 1), false);
    assert.equal(same(null, undefined), false);
  });

  test('NaN is the same as NaN, and 0 is not the same as -0', () => {
    assert.equal(same(Number.NaN, Number.NaN), true);
    assert.equal(same(0, -0), false);
  });

  test('a primitive is never the same as an object', () => {
    assert.equal(same(null, {}), false);
    assert.equal(same(undefined, {}), false);
    assert.equal(same('', []), false);
    assert.equal(same(0, [0]), false);
  });
});

describe('plain objects compare member by member', () => {
  test('equal members are the same value whatever the order of the keys', () => {
    assert.equal(same({ a: 1, b: 'x' }, { b: 'x', a: 1 }), true);
    assert.equal(same({}, {}), true);
  });

  test('a different member, a missing key or an extra key makes them differ', () => {
    assert.equal(same({ a: 1 }, { a: 2 }), false);
    assert.equal(same({ a: 1 }, { b: 1 }), false);
    assert.equal(same({ a: 1 }, { a: 1, b: 2 }), false);
  });

  test('nested objects and arrays compare all the way down', () => {
    assert.equal(same({ a: { b: [1, { c: 2 }] } }, { a: { b: [1, { c: 2 }] } }), true);
    assert.equal(same({ a: { b: [1, { c: 2 }] } }, { a: { b: [1, { c: 3 }] } }), false);
  });

  test('a key holding undefined counts as absent, as it is once the value has been through JSON', () => {
    assert.equal(same({ a: 1, b: undefined }, { a: 1 }), true);
    assert.equal(same({ a: undefined }, {}), true);
    assert.equal(same({ a: 1, b: undefined }, { a: 1, c: undefined }), true);
    assert.equal(same({ a: null }, {}), false, 'null is a value, not an absence');
  });

  test('an object with no prototype is plain', () => {
    const bare = Object.create(null) as Record<string, unknown>;
    bare.a = 1;
    assert.equal(same(bare, { a: 1 }), true);
  });
});

describe('arrays compare element by element', () => {
  test('equal elements in the same order are the same value; another order or length is not', () => {
    assert.equal(same([1, 'a', null], [1, 'a', null]), true);
    assert.equal(same([], []), true);
    assert.equal(same([1, 2], [2, 1]), false);
    assert.equal(same([1, 2], [1, 2, 3]), false);
    assert.equal(same([undefined], []), false);
  });

  test('an array is never the same as an object with the same keys', () => {
    assert.equal(same([1], { 0: 1 }), false);
    assert.equal(same([], {}), false);
  });
});

describe('everything else compares by Object.is', () => {
  test('a class instance, a date, a map or a function is the same only as itself', () => {
    class Point {
      readonly x: number;
      constructor(x: number) {
        this.x = x;
      }
    }
    const date = new Date(0);
    const map = new Map([[1, 2]]);
    const fn = (): number => 1;
    assert.equal(same(date, date), true);
    assert.equal(same(new Date(0), new Date(0)), false);
    assert.equal(same(map, map), true);
    assert.equal(same(new Map([[1, 2]]), new Map([[1, 2]])), false);
    assert.equal(same(fn, fn), true);
    assert.equal(same(fn, (): number => 1), false);
    const point = new Point(1);
    assert.equal(same(point, point), true);
    assert.equal(same(new Point(1), new Point(1)), false);
    assert.equal(same(new Point(1), { x: 1 }), false);
  });
});
