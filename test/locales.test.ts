/**
 * The desk's words (`src/locales/`): five complete label sets, each language's name in itself,
 * and `labelsFor`, which takes a locale tag as a browser gives it and answers English for a
 * language the package does not hold.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_LABELS, DOTAB_LOCALES, LOCALE_NAMES, en, kk, ko, labelsFor, uz, vi, type DotabLabels } from '../src/locales/index.ts';

const SETS: readonly (readonly [string, DotabLabels])[] = [['en', en], ['ko', ko], ['vi', vi], ['uz', uz], ['kk', kk]];
const KEYS = Object.keys(DEFAULT_LABELS).sort();

describe('the five label sets', () => {
  test('English is the default set', () => {
    assert.equal(en, DEFAULT_LABELS);
    assert.ok(KEYS.length >= 20, `the default set has ${KEYS.length} words`);
  });

  test('every set has every word of the default set, each a non-empty string, and no word beside them', () => {
    for (const [code, labels] of SETS) {
      assert.deepEqual(Object.keys(labels).sort(), KEYS, code);
      for (const key of KEYS) {
        const word = (labels as unknown as Record<string, unknown>)[key];
        assert.equal(typeof word, 'string', `${code}.${key}`);
        assert.notEqual((word as string).trim(), '', `${code}.${key}`);
      }
    }
  });

  test('each of the four translated sets differs from English in at least 20 of its words', () => {
    for (const [code, labels] of SETS.filter(([code]) => code !== 'en')) {
      const differing = KEYS.filter((key) => labels[key as keyof DotabLabels] !== DEFAULT_LABELS[key as keyof DotabLabels]);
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
    assert.equal(labelsFor('fr'), DEFAULT_LABELS);
    assert.equal(labelsFor('fr-KR'), DEFAULT_LABELS);
    assert.equal(labelsFor(''), DEFAULT_LABELS);
    assert.equal(labelsFor('-ko'), DEFAULT_LABELS, 'the language is what comes before the first separator');
  });

  test('a tag named like an object\'s built-in key is no language: English', () => {
    for (const tag of ['constructor', 'toString', '__proto__', 'hasOwnProperty-x']) assert.equal(labelsFor(tag), DEFAULT_LABELS, tag);
  });
});
