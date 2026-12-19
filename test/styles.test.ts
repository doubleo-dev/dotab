/**
 * What the controls' sheet must not state. Its rules were taken from an application whose pages
 * write a title as a heading in one place and as a paragraph, a summary or a legend in another, and
 * whose fields hold text areas drawn by the page itself: a class that states more than the
 * application's rule did changes the look of every such element in a programme that adopts it.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

interface Rule {
  readonly selectors: readonly string[];
  readonly declarations: ReadonlyMap<string, string>;
}

/** The sheet's rules, top level and inside `@media` alike, comments taken out. */
function rulesOf(path: string): Rule[] {
  const sheet = readFileSync(join(root, path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Rule[] = [];
  for (const match of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const head = (match[1] ?? '').trim();
    if (head.startsWith('@')) continue;
    const declarations = new Map<string, string>();
    for (const line of (match[2] ?? '').split(';')) {
      const colon = line.indexOf(':');
      if (colon > 0) declarations.set(line.slice(0, colon).trim(), line.slice(colon + 1).trim());
    }
    rules.push({ selectors: selectorsOf(head), declarations });
  }
  return rules;
}

/** A selector list's members: split at the commas that stand outside every bracket. */
function selectorsOf(list: string): string[] {
  const selectors: string[] = [];
  let depth = 0;
  let from = 0;
  for (let at = 0; at <= list.length; at += 1) {
    const character = list[at];
    if (character === '(') depth += 1;
    else if (character === ')') depth -= 1;
    else if (character === undefined || (character === ',' && depth === 0)) {
      selectors.push(list.slice(from, at).trim().replace(/\s+/g, ' '));
      from = at + 1;
    }
  }
  return selectors;
}

const controls = rulesOf('src/styles/controls.css');
const TITLES = ['.dotab-page-header__title', '.dotab-panel__title', '.dotab-panel__subtitle', '.dotab-dialog__title'];
const HEADING = ':where(h1, h2, h3)';

test('the sheet is read: the title classes and the heading rule are found', () => {
  for (const title of TITLES) {
    assert.ok(controls.some((rule) => rule.selectors.includes(title)), `${title} has a rule of its own`);
    assert.ok(controls.some((rule) => rule.selectors.includes(HEADING + title)), `${title} is named by the heading rule`);
  }
});

test('a title class states no weight: an h4, a paragraph or a summary that carries it keeps its own', () => {
  for (const rule of controls) {
    for (const selector of rule.selectors) {
      if (!TITLES.includes(selector)) continue;
      assert.equal(rule.declarations.get('font-weight'), undefined, `${selector} states a weight`);
    }
  }
});

test('the panel title lifts no margin but the one below it', () => {
  const own = controls.filter((rule) => rule.selectors.includes('.dotab-panel__title'));
  const margins = own.flatMap((rule) => [...rule.declarations.keys()].filter((name) => name.startsWith('margin')));
  assert.deepEqual(margins, ['margin-bottom']);
});

test('the house weight and the lifted margin come to an h1, h2 or h3 alone, and before the classes', () => {
  const heading = controls.filter((rule) => rule.selectors.some((selector) => selector.startsWith(HEADING)));
  assert.equal(heading.length, 1, 'one rule for the headings');
  const [rule] = heading;
  assert.ok(rule);
  assert.ok(rule.selectors.every((selector) => selector.startsWith(HEADING)), 'the rule names headings only');
  assert.equal(rule.declarations.get('font-weight'), '600');
  assert.equal(rule.declarations.get('margin'), '0');
  // Equal specificity, so the order decides: a class that states a margin must come after it.
  const at = controls.indexOf(rule);
  for (const title of TITLES) {
    const first = controls.findIndex((candidate) => candidate.selectors.includes(title));
    assert.ok(first > at, `${title} comes after the heading rule`);
  }
});

test('no rule of the controls names a text area: a page draws its own', () => {
  for (const rule of controls) {
    for (const selector of rule.selectors) assert.doesNotMatch(selector, /textarea/, selector);
  }
});

test('a field styles the inputs and the selects inside it', () => {
  const selectors = controls.flatMap((rule) => rule.selectors);
  assert.ok(selectors.includes('.dotab-field input'));
  assert.ok(selectors.includes('.dotab-field select'));
});
