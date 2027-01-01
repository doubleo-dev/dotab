/**
 * The desk's words (`src/locales/`): five complete label sets, each language's name in itself,
 * and `labelsFor`, which takes a locale tag as a browser gives it and answers English for a
 * language the package does not hold.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { LINK_GROUP_PALETTE } from '../src/core/palette.ts';
import {
  DEFAULT_EXTRA_LABELS, DEFAULT_LABELS, DOTAB_LOCALES, LOCALE_NAMES, en, formatLabel, kk, ko, labelsFor, uz, vi,
  type DotabAllLabels,
} from '../src/locales/index.ts';

const SETS: readonly (readonly [string, DotabAllLabels])[] = [['en', en], ['ko', ko], ['vi', vi], ['uz', uz], ['kk', kk]];
const KEYS = Object.keys(en).sort();
/** The words that are lists, not strings: the names of new link groups. */
const LISTS = ['linkGroupNames'];

describe('the five label sets', () => {
  test('English is the default words: the first set and those added since', () => {
    assert.deepEqual(en, { ...DEFAULT_LABELS, ...DEFAULT_EXTRA_LABELS });
    assert.ok(KEYS.length >= 20, `the default set has ${KEYS.length} words`);
  });

  test('the first set holds the words it held and no more: a program that lists its keys finds no new one', () => {
    assert.deepEqual(Object.keys(DEFAULT_LABELS).sort(), [
      'closeTab', 'closeWindow', 'dropBottom', 'dropCentre', 'dropLeft', 'dropRight', 'dropTop', 'emptyWindow', 'language',
      'linkGroup', 'loading', 'moveWindow', 'newLinkGroup', 'newTab', 'noLinkGroup', 'refresh', 'refreshing', 'renameLinkGroup',
      'retry', 'skipToContent', 'splitDown', 'splitRight', 'tabFailed', 'toDarkTheme', 'toLightTheme', 'toggleTheme',
    ]);
    for (const key of Object.keys(DEFAULT_EXTRA_LABELS)) assert.ok(!Object.hasOwn(DEFAULT_LABELS, key), key);
  });

  test('every set has every word of the default set, each a non-empty string, and no word beside them', () => {
    for (const [code, labels] of SETS) {
      assert.deepEqual(Object.keys(labels).sort(), KEYS, code);
      for (const key of KEYS.filter((name) => !LISTS.includes(name))) {
        const word = (labels as unknown as Record<string, unknown>)[key];
        assert.equal(typeof word, 'string', `${code}.${key}`);
        assert.notEqual((word as string).trim(), '', `${code}.${key}`);
      }
    }
  });

  test("every set names a new link group in its own language: eight different names, English's the palette's own", () => {
    assert.deepEqual([...en.linkGroupNames], [...LINK_GROUP_PALETTE]);
    for (const [code, labels] of SETS) {
      assert.equal(labels.linkGroupNames.length, 8, code);
      assert.equal(new Set(labels.linkGroupNames).size, 8, `${code}: eight different names`);
      for (const name of labels.linkGroupNames) assert.ok(typeof name === 'string' && name.trim() !== '', `${code}: ${name}`);
      if (code !== 'en') assert.equal(labels.linkGroupNames.filter((name) => LINK_GROUP_PALETTE.includes(name)).length, 0, `${code} names none in English`);
    }
  });

  test('a word with blanks to fill keeps every blank of the English one in each language', () => {
    for (const key of KEYS.filter((name) => !LISTS.includes(name))) {
      const blanks = (word: string) => [...word.matchAll(/\{([a-z]+)\}/gi)].map((match) => match[1]).sort();
      const english = blanks((en as unknown as Record<string, string>)[key]!);
      for (const [code, labels] of SETS) assert.deepEqual(blanks((labels as unknown as Record<string, string>)[key]!), english, `${code}.${key}`);
    }
  });

  test('a Korean word puts no particle that changes with the sound before it straight after a blank: a name may end either way', () => {
    // 은/는, 이/가, 을/를, 와/과, (으)로 follow the last sound of the word before; 의 and 에 do not.
    const variable = /\}(?:\(으\)로|으로|로|와|과|은|는|이|가|을|를)(?![가-힣])/u;
    for (const [key, word] of Object.entries(ko)) {
      if (typeof word === 'string') assert.doesNotMatch(word, variable, `ko.${key}: ${word}`);
    }
  });

  test("the bottom bar's words are in every language its own: none is left in English, and its four states are four words", () => {
    const words = ['bottomBar', 'moreGroups', 'noValue', 'stateOk', 'stateWarn', 'stateDanger', 'stateMuted'] as const;
    for (const [code, labels] of SETS) {
      assert.equal(new Set(words.map((word) => labels[word])).size, words.length, code);
      if (code !== 'en') for (const word of words) assert.notEqual(labels[word], en[word], `${code}.${word}`);
    }
  });

  test('formatLabel fills each blank by its name and leaves one with no value as it stands', () => {
    assert.equal(formatLabel('All {count} tabs of {window}', { count: 16 }), 'All 16 tabs of {window}');
    assert.equal(formatLabel('{a}{a}', { a: 'x' }), 'xx');
  });

  test('each of the four translated sets differs from English in at least 20 of its words', () => {
    for (const [code, labels] of SETS.filter(([code]) => code !== 'en')) {
      const differing = KEYS.filter((key) => labels[key as keyof DotabAllLabels] !== en[key as keyof DotabAllLabels]);
      assert.ok(differing.length >= 20, `${code} differs from English in ${differing.length} words`);
    }
  });
});

describe('DOTAB_LOCALES and LOCALE_NAMES', () => {
  test('the five languages, each with its name', () => {
    assert.deepEqual([...DOTAB_LOCALES].sort(), ['en', 'kk', 'ko', 'uz', 'vi']);
    assert.equal(new Set(DOTAB_LOCALES).size, 5);
    assert.deepEqual(Object.keys(LOCALE_NAMES).sort(), [...DOTAB_LOCALES].sort());
    for (const code of DOTAB_LOCALES) assert.notEqual(LOCALE_NAMES[code].trim(), '', code);
  });

  test('each name is written in its own language: five different names, English\'s in English', () => {
    assert.equal(LOCALE_NAMES.en, 'English');
    assert.equal(new Set(Object.values(LOCALE_NAMES)).size, 5);
  });

  test('every language listed has its set under labelsFor', () => {
    for (const [code, labels] of SETS) assert.equal(labelsFor(code), labels, code);
  });
});

describe('labelsFor', () => {
  test('a tag with a region or a script answers its language\'s set, whatever its case and separator', () => {
    assert.equal(labelsFor('ko-KR'), ko);
    assert.equal(labelsFor('UZ_latn'), uz);
    assert.equal(labelsFor('uz-Latn-UZ'), uz);
    assert.equal(labelsFor('vi-VN'), vi);
    assert.equal(labelsFor('KK'), kk);
    assert.equal(labelsFor('en-GB'), en);
  });

  test('a language the package does not hold, or no tag at all, answers English', () => {
    assert.equal(labelsFor('fr'), en);
    assert.equal(labelsFor('fr-KR'), en);
    assert.equal(labelsFor(''), en);
    assert.equal(labelsFor('-ko'), en, 'the language is what comes before the first separator');
  });

  test('a tag named like an object\'s built-in key is no language: English', () => {
    for (const tag of ['constructor', 'toString', '__proto__', 'hasOwnProperty-x']) assert.equal(labelsFor(tag), en, tag);
  });
});
