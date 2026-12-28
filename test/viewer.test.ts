/** The file viewer's arithmetic, its words, and what its sources may hold. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { VIEWER_LABELS, viewerLabelsFor } from '../src/locales/viewer.ts';
import {
  clampZoom, clockTime, DEFAULT_VIEWER_LOOK, isLength, isViewerCommand, NO_WHEEL_TURNS, pageInView, pagesToDraw, pageTops, readViewerLook, scaleOf,
  sharedSharpness, sharpness, turnByWheel, VIEWER_ZOOMS, wheelZoom, type WheelTurns,
} from '../src/viewer/model.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const A4 = { width: 600, height: 800 };

describe('what comes from a store or another window', () => {
  test('a look is read part by part, and nothing else of it is kept', () => {
    assert.deepEqual(readViewerLook({ mode: 'one', zoom: 2, name: 'x' }), { mode: 'one', zoom: 2 });
    assert.deepEqual(readViewerLook({ mode: 'two', zoom: 'page' }), { mode: 'all', zoom: 'page' });
    assert.deepEqual(readViewerLook({ mode: 'one', zoom: 1e9 }), { mode: 'one', zoom: 5 });
    for (const wrong of [null, undefined, 7, 'one', [], { zoom: NaN }, { zoom: '2' }, { zoom: {} }]) assert.deepEqual(readViewerLook(wrong), DEFAULT_VIEWER_LOOK);
  });

  test('a command is a word of the list or a whole page number', () => {
    for (const known of ['in', 'fit-page', 'one', 'print', 'mute', { page: 3 }]) assert.ok(isViewerCommand(known), String(known));
    for (const wrong of ['', 'close', 'constructor', null, 3, {}, { page: '3' }, { page: 1.5 }]) assert.ok(!isViewerCommand(wrong), String(wrong));
  });
});

describe('sizes', () => {
  test('a zoom stays between a quarter and five times, and under a lower bound given', () => {
    assert.deepEqual([clampZoom(0), clampZoom(9), clampZoom(4, 3), clampZoom(4, 0.1)], [0.25, 5, 3, 0.25]);
    for (const offered of VIEWER_ZOOMS) assert.equal(clampZoom(offered), offered);
  });

  test('a notch of the wheel is a tenth, in pixels or in lines, and back again; a trackpad\'s little is little', () => {
    assert.ok(Math.abs(wheelZoom(1, -100) - 1.105) < 0.001);
    assert.equal(wheelZoom(1, -3, true), wheelZoom(1, -100));
    assert.ok(Math.abs(wheelZoom(wheelZoom(1, -100), 100) - 1) < 1e-9);
    assert.ok(Math.abs(wheelZoom(1, -1) - 1.01) < 0.001);
  });

  test('a page is fitted by its width, or whole, and never made larger than twice', () => {
    const room = { width: 624, height: 424 };
    assert.equal(scaleOf('width', A4, 600, room), 1);
    assert.equal(scaleOf('page', A4, 600, room), 0.5);
    assert.equal(scaleOf('width', { width: 10, height: 10 }, 10, room), 2);
    assert.equal(scaleOf(3, A4, 600, room), 3);
    assert.equal(scaleOf('page', { width: 6000, height: 4000 }, 6000, room), 0.1);
    assert.equal(scaleOf('width', { width: 12_000, height: 40 }, 12_000, room, 0.1), 0.05);
    assert.equal(scaleOf('width', A4, 600, room, 0.5), 0.5, 'nor larger than what is laid out may be');
  });

  test('a drawing is as sharp as the screen, within its bound of pixels', () => {
    assert.equal(sharpness(A4, 1, 2), 2);
    const bound = sharpness(A4, 5, 3);
    assert.ok(Math.abs(bound * bound * 600 * 800 - 16e6) < 1);
    assert.equal(sharpness({ width: 100, height: 32_768 }, 1, 1), 0.5, 'and no side longer than a browser draws');
  });

  test('all drawings together stay within what the program allows, wherever the reader is', () => {
    const wide = Array.from({ length: 200 }, (_, at) => (at % 3 ? { width: 6500, height: 60 } : A4));
    for (const [scale, density, room, most] of [[5, 1, 700, 8e6], [1, 2, 900, 4e6], [0.25, 3, 600, 1e6]] as const) {
      const tops = pageTops(wide, scale);
      const share = sharedSharpness(wide, tops, scale, density, room, most);
      assert.ok(share < 1);
      let largest = 0;
      for (let scrolled = 0; scrolled < tops.at(-1)!; scrolled += room / 3) {
        const { draw } = pagesToDraw(wide, tops, scale, scrolled, room);
        const pixels = draw.reduce((sum, at) => sum + wide[at]!.width * wide[at]!.height * (share * sharpness(wide[at]!, scale, density)) ** 2, 0);
        largest = Math.max(largest, pixels);
      }
      assert.ok(largest <= most * 1.0001 && largest > most / 2, String(largest));
    }
    assert.equal(sharedSharpness([A4, A4], pageTops([A4, A4], 1), 1, 1, 600, 64e6), 1);
  });

  test('a length is a positive finite number', () => {
    assert.ok(isLength(0.5));
    for (const wrong of [0, -1, NaN, Infinity, 1e155, '3', null, undefined]) assert.ok(!isLength(wrong), String(wrong));
  });
});

describe('the pages', () => {
  const pages = Array.from({ length: 100 }, () => A4);
  const tops = pageTops(pages, 1);

  test('each begins a gap under the one before', () => assert.deepEqual(tops.slice(0, 3), [12, 824, 1636]));

  test('the page in view is the last that begins above a third of the room', () => {
    assert.equal(pageInView(tops, 0, 600), 0);
    assert.equal(pageInView(tops, 624, 600), 1);
    assert.equal(pageInView(tops, 623, 600), 0);
    assert.equal(pageInView(tops, 1e9, 600), 99);
    assert.equal(pageInView([], 0, 600), 0);
  });

  test('those near the view are drawn, the nearest first, some more are kept, and the rest given back', () => {
    const { draw, keep } = pagesToDraw(pages, tops, 1, tops[50]!, 600);
    assert.equal(draw[0], 50);
    assert.deepEqual([...draw].sort((a, b) => a - b), [49, 50, 51]);
    assert.ok(keep.size < 8 && draw.every((page) => keep.has(page)) && !keep.has(0) && !keep.has(99));
  });
});

describe('the wheel over one page at a time', () => {
  /** Runs turns of the wheel [ms, delta, at the end?] and answers when a page turned. */
  const run = (whole: boolean, ...wheels: [number, number, boolean][]): number[] => {
    let state: WheelTurns = NO_WHEEL_TURNS;
    return wheels.filter(([now, delta, atEnd]) => {
      const seen = turnByWheel(state, { now, delta, atEnd, whole });
      state = seen.state;
      return seen.turns;
    }).map(([now]) => now);
  };

  test('the gesture that reaches a page\'s end stops there; a fresh one turns, once', () => {
    assert.deepEqual(run(false, [0, 100, false], [50, 100, false], [100, 100, true], [150, 100, true]), []);
    assert.deepEqual(run(false, [0, 100, false], [100, 100, true], [400, 100, true], [450, 100, true], [500, 100, true]), [400]);
  });

  test('over a page that stands whole a mouse\'s wheel that goes on turns again; a trackpad\'s end does not', () => {
    assert.deepEqual(run(true, [0, 100, true], [100, 100, true], [300, 100, true], [450, 100, true]), [0, 450]);
    assert.deepEqual(run(true, ...Array.from({ length: 60 }, (_, at): [number, number, boolean] => [at * 16, 8, true])), [0]);
  });
});

test('a clock', () => {
  assert.deepEqual([0, 7.9, 750, 3723, NaN, Infinity, -1].map(clockTime), ['0:00', '0:07', '12:30', '1:02:03', '0:00', '0:00', '0:00']);
});

describe('the words', () => {
  const blanks = (word: string) => [...word.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

  test('each language has every word, with the blanks of the English one', () => {
    for (const [code, labels] of Object.entries(VIEWER_LABELS)) {
      assert.deepEqual(Object.keys(labels).sort(), Object.keys(VIEWER_LABELS.en).sort(), code);
      for (const [key, word] of Object.entries(labels)) {
        assert.notEqual(word.trim(), '', `${code}.${key}`);
        assert.deepEqual(blanks(word), blanks(VIEWER_LABELS.en[key as keyof typeof VIEWER_LABELS.en]), `${code}.${key}`);
      }
    }
  });

  test('a locale tag answers its language, another English', () => {
    assert.equal(viewerLabelsFor('ko-KR'), VIEWER_LABELS.ko);
    assert.equal(viewerLabelsFor('constructor'), VIEWER_LABELS.en);
  });
});

describe('the sources', () => {
  const sources = ['src/viewer/index.ts', 'src/viewer/model.ts', 'src/viewer/shell.ts', 'src/locales/viewer.ts'];

  test('hold no React, no markup taken as such, no request, no store and no message', () => {
    for (const file of sources) {
      const text = readFileSync(join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      assert.doesNotMatch(text, /innerHTML|outerHTML|insertAdjacent|DOMParser|document\.write|\bfetch\(|XMLHttpRequest|WebSocket|Storage|postMessage|https?:\/\/(?!www\.w3\.org)/, file);
      for (const [, from] of text.matchAll(/\bfrom '([^']+)'/g)) assert.match(from!, /^\.\.?\/(?:locales\/viewer|model|shell|\.\.\/locales\/viewer)\.ts$|^\.\.\/locales\/viewer\.ts$|^\.\.\/select\.ts$/, file);
    }
  });

  test('the dropdown the bar uses brings none of these either: two plain functions and nothing else', () => {
    const text = readFileSync(join(root, 'src/select.ts'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(text, /innerHTML|outerHTML|insertAdjacent|DOMParser|document\.write|\bfetch\(|XMLHttpRequest|WebSocket|Storage|postMessage/);
    assert.deepEqual([...text.matchAll(/\bfrom '([^']+)'/g)].map((found) => found[1]), ['./core/placement.ts', './core/typed.ts']);
  });

  test('the desk\'s own entries do not reach the viewer, so their bundle does not grow', () => {
    for (const file of ['src/index.ts', 'src/core/index.ts', 'src/react/index.ts', 'src/vanilla/index.ts', 'src/locales/index.ts', 'src/styles/index.css']) {
      assert.doesNotMatch(readFileSync(join(root, file), 'utf8'), /viewer/, file);
    }
  });

  test('the sheet names tokens the desk has, no text under 12 pixels and no address', () => {
    const sheet = readFileSync(join(root, 'src/styles/viewer.css'), 'utf8');
    const tokens = readFileSync(join(root, 'src/styles/tokens.css'), 'utf8');
    for (const [, token] of sheet.matchAll(/var\((--dotab-[\w-]+)/g)) assert.ok(tokens.includes(`${token}:`), token);
    for (const [, size] of sheet.matchAll(/font-size: (\d+)px/g)) assert.ok(Number(size) >= 12, size);
    assert.doesNotMatch(sheet, /url\(|@import/);
  });
});
