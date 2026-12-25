/**
 * The documents are held to the sources they describe: the README's example is the type-checked
 * file, and the look's document names every class of the stylesheets and no class they lack.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path: string): string => readFileSync(join(root, path), 'utf8');

describe('the README', () => {
  test("its first desk is examples/first-desk.tsx, word for word", () => {
    const readme = read('README.md');
    const heading = readme.indexOf('### A first desk');
    assert.notEqual(heading, -1, 'the section is there');
    const open = readme.indexOf('```tsx\n', heading);
    const close = readme.indexOf('\n```', open);
    assert.ok(open !== -1 && close !== -1, 'the section holds a code block');
    assert.equal(`${readme.slice(open + '```tsx\n'.length, close)}\n`, read('examples/first-desk.tsx'));
  });

  test('every script it names is one of the package', () => {
    const scripts = Object.keys((JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts);
    const named = [...read('README.md').matchAll(/npm run ([a-z:]+)/g)].map((match) => match[1]!);
    assert.ok(named.length > 0);
    for (const script of named) assert.ok(scripts.includes(script), `npm run ${script}`);
  });

  test('every file and directory it points to exists', () => {
    // What a run writes is not in a fresh clone: the browser checks' results and pictures.
    const written = new Set(['test/browser/out/']);
    const paths = [...read('README.md').matchAll(/`((?:docs|examples|demo|src|test)\/[A-Za-z0-9_./-]*)`/g)]
      .map((match) => match[1]!)
      .filter((path) => !written.has(path));
    assert.ok(paths.length > 5);
    for (const path of paths) {
      assert.doesNotThrow(() => (path.endsWith('/') ? readdirSync(join(root, path)) : readFileSync(join(root, path))), path);
    }
  });
});

/** Every `dotab-…` class a stylesheet has a rule for. */
function classesOfStyles(): Set<string> {
  const found = new Set<string>();
  for (const name of readdirSync(join(root, 'src', 'styles'))) {
    if (!name.endsWith('.css') || name === 'index.css') continue;
    const sheet = read(join('src', 'styles', name)).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of sheet.matchAll(/\.(dotab-[a-z0-9]+(?:(?:__|--|-)[a-z0-9]+)*)/g)) found.add(match[1]!);
  }
  return found;
}

/**
 * Every class the look's document names: in its markup (`class="…"`) and in its tables, where
 * `__element` continues the block of the last whole name and `--modifier` the last name itself.
 */
function classesOfLook(): Set<string> {
  const text = read('docs/look.md');
  const found = new Set<string>();
  for (const match of text.matchAll(/class="([^"]+)"/g)) {
    for (const name of match[1]!.split(/\s+/)) if (name.startsWith('dotab-')) found.add(name);
  }
  for (const line of text.split('\n')) {
    if (!line.startsWith('| `')) continue;
    const cell = line.split('|')[1] ?? '';
    let block: string | null = null;
    let last: string | null = null;
    for (const match of cell.matchAll(/`([^`]+)`/g)) {
      const token = match[1]!;
      let name: string | null = null;
      if (token.startsWith('dotab-')) {
        name = token;
        block = token.split(/__|--/)[0]!;
      } else if (token.startsWith('__') && block !== null) {
        name = block + token;
      } else if (token.startsWith('--') && last !== null && !/^--dotab-/.test(token)) {
        name = last.split('--')[0]! + token;
      }
      if (name === null) continue;
      found.add(name);
      if (!token.startsWith('--')) last = name;
    }
  }
  return found;
}

/**
 * Every `dotab-…` class the components draw, read from their sources. Three names of that form
 * are no classes: two test ids and the id of the frame's content.
 */
function classesOfComponents(): Set<string> {
  const notClasses = new Set(['dotab-theme-toggle', 'dotab-refresh', 'dotab-content']);
  const found = new Set<string>();
  for (const directory of ['src/react', 'src/vanilla']) {
    for (const name of readdirSync(join(root, directory))) {
      if (!name.endsWith('.tsx')) continue;
      const source = read(join(directory, name)).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      for (const match of source.matchAll(/(?<![A-Za-z0-9-])(dotab-[a-z0-9]+(?:(?:__|--|-)[a-z0-9]+)*)/g)) {
        if (!notClasses.has(match[1]!)) found.add(match[1]!);
      }
    }
  }
  return found;
}

describe("the look's document", () => {
  test('names every class the stylesheets have a rule for', () => {
    const documented = classesOfLook();
    const missing = [...classesOfStyles()].filter((name) => !documented.has(name)).sort();
    assert.deepEqual(missing, []);
  });

  test('names every class the components draw', () => {
    const documented = classesOfLook();
    const missing = [...classesOfComponents()].filter((name) => !documented.has(name)).sort();
    assert.deepEqual(missing, []);
  });

  test('names no class that is neither styled nor drawn', () => {
    const known = new Set([...classesOfStyles(), ...classesOfComponents()]);
    const stray = [...classesOfLook()].filter((name) => !known.has(name)).sort();
    assert.deepEqual(stray, []);
  });

  test('gives every token of the dark theme, and no token the sheets do not define', () => {
    const sheet = read('src/styles/tokens.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const dark = sheet.slice(sheet.indexOf(':root {'), sheet.indexOf(':root[data-theme'));
    const defined = new Set([...dark.matchAll(/(--dotab-[a-z0-9-]+)\s*:/g)].map((match) => match[1]!));
    const text = read('docs/look.md');
    const table = text.slice(text.indexOf('## Tokens'), text.indexOf('## The chrome, as markup'));
    const named = new Set<string>();
    for (const line of table.split('\n')) {
      if (!line.startsWith('| `--dotab-')) continue;
      for (const match of (line.split('|')[1] ?? '').matchAll(/`(--dotab-[a-z0-9-]+)`/g)) named.add(match[1]!);
    }
    // The table writes the eight link colours, and their eight grounds, as runs from the first to the last.
    for (let index = 0; index < 8; index += 1) named.add(`--dotab-link-${index}`).add(`--dotab-link-${index}-soft`);
    assert.deepEqual([...defined].filter((token) => !named.has(token)).sort(), [], 'defined and not in the table');
    assert.deepEqual([...named].filter((token) => !defined.has(token)).sort(), [], 'in the table and not defined');
  });
});

describe('the reference', () => {
  test('gives every export a line of its own, and every line says what the export is for', () => {
    const lines = read('docs/api.md').split('\n').filter((line) => line.startsWith('- **`'));
    assert.ok(lines.length > 150, `${lines.length} exports listed`);
    const bare = lines.filter((line) => /\((?:function|interface|type|class|constant|value)\)$/.test(line));
    assert.deepEqual(bare, [], 'exports with no comment of their own');
  });
});
