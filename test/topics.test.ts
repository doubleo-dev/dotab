/**
 * Topics (`src/core/topics.ts`): what one tab changes, the others read again by themselves. A tab
 * announces a topic; every tab that shows it holds the topic's version as a reason to read again.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { createTopicBus } from '../src/core/topics.ts';

describe('versions', () => {
  test('a topic never announced is at version 0', () => {
    const bus = createTopicBus();
    assert.equal(bus.version('case:42'), 0);
    assert.equal(bus.version(''), 0);
  });

  test('an announcement raises its topic, and nothing of another', () => {
    const bus = createTopicBus();
    bus.announce('case:42');
    assert.equal(bus.version('case:42'), 1);
    assert.equal(bus.version('case:43'), 0);
    assert.equal(bus.version('customers'), 0);
    bus.announce('case:43');
    assert.equal(bus.version('case:42'), 1);
    assert.equal(bus.version('case:43'), 1);
    bus.announce('case:42');
    assert.equal(bus.version('case:42'), 2, 'the version counts every announcement');
  });

  test('one announcement may name several topics, raising each once', () => {
    const bus = createTopicBus();
    bus.announce('case:42', 'customers');
    assert.equal(bus.version('case:42'), 1);
    assert.equal(bus.version('customers'), 1);
  });

  test('a topic named twice in one announcement is one announcement of it', () => {
    const bus = createTopicBus();
    bus.announce('customers', 'customers');
    assert.equal(bus.version('customers'), 1);
  });

  test('any string is a topic, the empty one included', () => {
    const bus = createTopicBus();
    bus.announce('', 'case:42/photos', 'Ünïcode');
    for (const topic of ['', 'case:42/photos', 'Ünïcode']) assert.equal(bus.version(topic), 1, JSON.stringify(topic));
  });

  test('two buses are independent', () => {
    const first = createTopicBus();
    const second = createTopicBus();
    first.announce('customers');
    assert.equal(second.version('customers'), 0);
  });
});

describe('subscribers', () => {
  test('every subscriber is told of every announcement, and one that left is told nothing', () => {
    const bus = createTopicBus();
    let a = 0;
    let b = 0;
    const leaveA = bus.subscribe(() => { a += 1; });
    bus.subscribe(() => { b += 1; });
    bus.announce('case:42');
    leaveA();
    bus.announce('case:42');
    assert.deepEqual([a, b], [1, 2]);
  });

  test('an announcement of several topics is told once, after every version is raised', () => {
    const bus = createTopicBus();
    const seen: [number, number][] = [];
    bus.subscribe(() => { seen.push([bus.version('case:42'), bus.version('customers')]); });
    bus.announce('case:42', 'customers');
    assert.deepEqual(seen, [[1, 1]]);
  });

  test('an announcement of nothing changes nothing and tells no one', () => {
    const bus = createTopicBus();
    let calls = 0;
    bus.subscribe(() => { calls += 1; });
    bus.announce();
    assert.equal(calls, 0);
  });

  test('leaving twice is harmless', () => {
    const bus = createTopicBus();
    let calls = 0;
    const leave = bus.subscribe(() => { calls += 1; });
    leave();
    assert.doesNotThrow(leave);
    bus.announce('customers');
    assert.equal(calls, 0);
  });

  test('a listener may leave while being called; the others are still told, and it is told no more', () => {
    const bus = createTopicBus();
    const calls: string[] = [];
    const leaveFirst = bus.subscribe(() => {
      calls.push('first');
      leaveFirst();
    });
    bus.subscribe(() => { calls.push('second'); });
    bus.announce('customers');
    bus.announce('customers');
    assert.deepEqual(calls, ['first', 'second', 'second']);
  });

  test('a listener may make another leave while being called; it is told no more after that announcement', () => {
    const bus = createTopicBus();
    const calls: string[] = [];
    let leaveThird = (): void => undefined;
    bus.subscribe(() => {
      calls.push('first');
      leaveThird();
    });
    bus.subscribe(() => { calls.push('second'); });
    leaveThird = bus.subscribe(() => { calls.push('third'); });
    bus.announce('customers');
    calls.length = 0;
    bus.announce('customers');
    assert.deepEqual(calls, ['first', 'second']);
  });

  test('a listener subscribed during an announcement is told of the next one, not of the one under way', () => {
    const bus = createTopicBus();
    const calls: string[] = [];
    let joined = false;
    bus.subscribe(() => {
      calls.push('first');
      if (!joined) {
        joined = true;
        bus.subscribe(() => { calls.push('late'); });
      }
    });
    bus.announce('customers');
    assert.deepEqual(calls, ['first']);
    bus.announce('customers');
    assert.deepEqual(calls, ['first', 'first', 'late']);
  });
});
