/**
 * The renderer is kept thin by a rule a machine can check: the operations that answer a new
 * session, or a new tree, are applied in one place, the session hook. No other module of the
 * rendering layer imports one as a value; a component calls what the hook hands down, so logic
 * cannot quietly move into the layer that only a browser can test.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** The one module that applies operations. */
const SESSION_HOOK = 'src/react/useDotabSession.ts';

/** Every exported function of a core module, by name. */
function exportedFunctions(file: string): string[] {
  const source = readFileSync(join(root, file), 'utf8');
  return [...source.matchAll(/^export function ([A-Za-z0-9_]+)/gm)].map((match) => match[1]!);
}

/** What only reads a session or a tree: anything may import these. */
const READS = new Set([
  'findTab', 'lookupTabTypes', 'linkGroupOf', 'canJoinLinkGroup', 'listWindows', 'findWindow', 'windowHoldingTab', 'siblingOf',
  'layoutWindowTree', 'retainLaidOutWindows', 'resetTabIdCounterForTests', 'resetWindowIdCounterForTests',
  'parentSplit', 'enclosingSplit', 'besidePlace', 'besidePlaceIn', 'isBesideLinkGroup', 'standingBesideLink',
]);

const OPERATIONS = new Set(
  ['src/core/session.ts', 'src/core/linkGroups.ts', 'src/core/windowTree.ts', 'src/core/beside.ts']
    .flatMap(exportedFunctions)
    .filter((name) => !READS.has(name)),
);

/** The names under which the core's index hands out the tree's operations that share a name with the session's. */
const INDEX_ALIASES: Readonly<Record<string, string>> = {
  closeTreeWindow: 'closeWindow',
  splitTreeWindow: 'splitWindow',
  swapTreeWindows: 'swapWindows',
};

/** The modules an operation can be imported from: the four that hold them, and the index that hands them all out. */
const FROM_THE_MODEL = String.raw`'[^']*core\/(?:session|linkGroups|windowTree|beside|index)\.ts'`;

/** The names a module imports as values from the model, by the name the model gives each. */
function valueImports(file: string): string[] {
  const source = readFileSync(join(root, file), 'utf8');
  const names: string[] = [];
  for (const match of source.matchAll(new RegExp(String.raw`^import\s+(type\s+)?\{([^}]*)\}\s+from\s+${FROM_THE_MODEL};`, 'gm'))) {
    if (match[1] !== undefined) continue;
    for (const part of match[2]!.split(',')) {
      const name = part.trim();
      if (name === '' || name.startsWith('type ')) continue;
      const imported = name.split(/\s+as\s+/)[0]!;
      names.push(INDEX_ALIASES[imported] ?? imported);
    }
  }
  return names;
}

/** The modules of the model a module imports whole (`import * as model from …`): every operation at once. */
function wholeImports(file: string): string[] {
  const source = readFileSync(join(root, file), 'utf8');
  return [...source.matchAll(new RegExp(String.raw`^import\s+\*\s+as\s+\w+\s+from\s+(${FROM_THE_MODEL});`, 'gm'))].map((match) => match[1]!);
}

function renderingModules(): string[] {
  return ['src/react', 'src/vanilla']
    .flatMap((directory) => readdirSync(join(root, directory)).map((name) => `${directory}/${name}`))
    .filter((file) => /\.tsx?$/.test(file));
}

describe('the renderer is thin', () => {
  test('the operations are known: the model has them, and the readers named here exist', () => {
    assert.ok(OPERATIONS.size >= 30, `${OPERATIONS.size} operations`);
    for (const name of ['openTab', 'closeTab', 'moveTab', 'resizeWindow', 'driveLinkGroup', 'splitWindow', 'resizeSplit']) {
      assert.ok(OPERATIONS.has(name), name);
    }
    const every = new Set(['src/core/session.ts', 'src/core/linkGroups.ts', 'src/core/windowTree.ts', 'src/core/beside.ts'].flatMap(exportedFunctions));
    for (const name of READS) assert.ok(every.has(name), `${name} is exported by the model`);
  });

  test('the session hook applies them', () => {
    const applied = valueImports(SESSION_HOOK).filter((name) => OPERATIONS.has(name));
    assert.ok(applied.length >= 15, `${applied.length} operations applied by the hook`);
  });

  test('no other module of the rendering layer imports an operation as a value', () => {
    const modules = renderingModules().filter((file) => file !== SESSION_HOOK);
    assert.ok(modules.length >= 15, `${modules.length} modules read`);
    const offending = modules.flatMap((file) => valueImports(file).filter((name) => OPERATIONS.has(name)).map((name) => `${file}: ${name}`));
    assert.deepEqual(offending, []);
  });

  test('nor a whole module of the model, which would hold them all', () => {
    const modules = renderingModules().filter((file) => file !== SESSION_HOOK);
    assert.deepEqual(modules.flatMap((file) => wholeImports(file).map((from) => `${file}: * from ${from}`)), []);
  });

  test("nor anything from the package's root entry, which hands out the whole model", () => {
    const offending = renderingModules().filter((file) => /\bfrom\s+'(?:\.\.\/)+index\.ts'/.test(readFileSync(join(root, file), 'utf8')));
    assert.deepEqual(offending, []);
    assert.match("import { closeTab } from '../index.ts';", /\bfrom\s+'(?:\.\.\/)+index\.ts'/, 'the scan sees such an import');
  });

  test('the scan sees what it must: an operation through the index, under its other name, and a whole module', () => {
    const through = "import { closeTab, closeTreeWindow as shut, type Session } from '../core/index.ts';\nimport * as model from '../core/session.ts';\n";
    const names = [...through.matchAll(new RegExp(String.raw`^import\s+(type\s+)?\{([^}]*)\}\s+from\s+${FROM_THE_MODEL};`, 'gm'))]
      .flatMap((match) => match[2]!.split(',').map((part) => part.trim()).filter((name) => name !== '' && !name.startsWith('type ')))
      .map((name) => name.split(/\s+as\s+/)[0]!)
      .map((name) => INDEX_ALIASES[name] ?? name);
    assert.deepEqual(names, ['closeTab', 'closeWindow']);
    assert.ok(names.every((name) => OPERATIONS.has(name)));
    assert.equal([...through.matchAll(new RegExp(String.raw`^import\s+\*\s+as\s+\w+\s+from\s+(${FROM_THE_MODEL});`, 'gm'))].length, 1);
  });
});
