/**
 * The faces of the look, read from the stylesheets: Korean faces are named, and words are not set
 * in the monospaced face.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name: string): string => readFileSync(join(root, 'src', 'styles', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

interface Rule {
  /** The `@media` the rule stands in, or `null` at the top level. */
  readonly media: string | null;
  readonly selector: string;
  readonly declarations: ReadonlyMap<string, string>;
}

/** Every rule of a sheet, one per selector of its list, with the `@media` it stands in. */
function rulesOf(name: string): Rule[] {
  const sheet = read(name);
  const rules: Rule[] = [];
  let media: string | null = null;
  let depth = 0;
  let head = '';
  let at = 0;
  while (at < sheet.length) {
    const character = sheet[at]!;
    if (character === '{') {
      const trimmed = head.trim();
      if (trimmed.startsWith('@media')) {
        media = trimmed;
        depth += 1;
        head = '';
        at += 1;
        continue;
      }
      const close = sheet.indexOf('}', at);
      const declarations = new Map<string, string>();
      for (const line of sheet.slice(at + 1, close).split(';')) {
        const colon = line.indexOf(':');
        if (colon > 0) declarations.set(line.slice(0, colon).trim(), line.slice(colon + 1).trim().replace(/\s+/g, ' '));
      }
      for (const selector of selectorsOf(trimmed)) rules.push({ media, selector, declarations });
      head = '';
      at = close + 1;
      continue;
    }
    if (character === '}') {
      depth -= 1;
      if (depth === 0) media = null;
      head = '';
    } else {
      head += character;
    }
    at += 1;
  }
  return rules;
}

/** A selector list's members, split at the commas outside every bracket. */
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

const shell = rulesOf('shell.css');
const controls = rulesOf('controls.css');
const every = [...shell, ...controls];

/** The declaration a selector's own top-level rules give a property, the last one winning. */
function declared(rules: readonly Rule[], selector: string, property: string): string | undefined {
  let value: string | undefined;
  for (const rule of rules) if (rule.media === null && rule.selector === selector && rule.declarations.has(property)) value = rule.declarations.get(property);
  return value;
}

describe('faces', () => {
  const tokens = read('tokens.css');

  test('the interface face names the systems\' own faces first, then a Korean face of each system', () => {
    const stack = /--dotab-font-sans:\s*([^;]+);/.exec(tokens)?.[1]?.split(',').map((face) => face.trim()) ?? [];
    assert.deepEqual(stack, [
      '-apple-system', 'BlinkMacSystemFont', "'Segoe UI'", 'Roboto', 'Helvetica', 'Arial',
      "'Apple SD Gothic Neo'", "'Malgun Gothic'", "'Noto Sans KR'", "'Noto Sans CJK KR'", 'sans-serif',
    ]);
  });

  test('a badge carries words in the interface face', () => {
    assert.equal(declared(controls, '.dotab-badge', 'font-family'), 'var(--dotab-font-sans)');
  });

  test('the monospaced face is kept for codes and glyphs alone', () => {
    const codes = new Set([
      '.dotab-brand__mark', '.dotab-tab-unknown', '.dotab-tab-failed__detail', '.dotab-tab-strip__glyph',
      '.dotab-launcher__glyph', '.dotab-table__mono',
    ]);
    const mono = every.filter((rule) => rule.declarations.get('font-family') === 'var(--dotab-font-mono)').map((rule) => rule.selector);
    assert.ok(mono.length > 0);
    assert.deepEqual(mono.filter((selector) => !codes.has(selector)), []);
  });
});
