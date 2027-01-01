/**
 * The shape of the package as its sources say it: every module under `src/core/` stands alone (it
 * imports only its siblings, by their `.ts` names, and touches no browser global outside the one
 * store that is made for the browser); `src/core/index.ts` exports everything the modules export
 * but the helpers that reset the id counters for tests; and React is imported only where the
 * components and hooks live. The names are read from the files themselves, so a module that gains
 * an export the index forgets fails here.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

/** Every module this process resolves, recorded before any source is loaded. */
const resolved: string[] = [];
registerHooks({
  resolve(specifier, context, nextResolve) {
    resolved.push(specifier);
    return nextResolve(specifier, context);
  },
});

const coreDir = fileURLToPath(new URL('../src/core/', import.meta.url));

/** Every `.ts` file under `src/core/`, by its path relative to that directory. */
const files = readdirSync(coreDir, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts') && statSync(path.join(coreDir, file)).isFile())
  .map((file) => file.split(path.sep).join('/'))
  .sort();

const sources = new Map(files.map((file) => [file, readFileSync(path.join(coreDir, file), 'utf8')] as const));

/**
 * The source with its comments blanked out (and, unless `keepStrings`, the insides of its string
 * and template literals too), every other character where it was, so an offset in the answer is
 * an offset in the source.
 */
function codeOf(source: string, keepStrings: boolean): string {
  const out = source.split('');
  const blank = (from: number, to: number): void => {
    for (let index = from; index < to; index += 1) if (out[index] !== '\n') out[index] = ' ';
  };
  /** The brace depth at which each open `${` of a template literal began. */
  const templates: number[] = [];
  let depth = 0;
  let index = 0;
  while (index < source.length) {
    const char = source[index];
    const next = source[index + 1];
    if (char === '/' && next === '/') {
      const end = source.indexOf('\n', index);
      const stop = end === -1 ? source.length : end;
      blank(index, stop);
      index = stop;
      continue;
    }
    if (char === '/' && next === '*') {
      const end = source.indexOf('*/', index + 2);
      const stop = end === -1 ? source.length : end + 2;
      blank(index, stop);
      index = stop;
      continue;
    }
    if (char === "'" || char === '"') {
      let end = index + 1;
      while (end < source.length && source[end] !== char && source[end] !== '\n') end += source[end] === '\\' ? 2 : 1;
      if (!keepStrings) blank(index + 1, end);
      index = end + 1;
      continue;
    }
    if (char === '`' || (char === '}' && templates.length > 0 && templates[templates.length - 1] === depth)) {
      if (char === '}') templates.pop();
      let end = index + 1;
      while (end < source.length && source[end] !== '`' && !(source[end] === '$' && source[end + 1] === '{')) end += source[end] === '\\' ? 2 : 1;
      if (!keepStrings) blank(index + 1, end);
      if (source[end] === '$') {
        templates.push(depth);
        index = end + 2;
      } else {
        index = end + 1;
      }
      continue;
    }
    if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
    index += 1;
  }
  return out.join('');
}

/** The offsets of the body braces of `function name`, in code whose strings are blanked. */
function bodyOf(code: string, name: string): readonly [number, number] {
  const at = code.search(new RegExp(`\\bfunction\\s+${name}\\b`));
  assert.ok(at >= 0, `function ${name} is declared`);
  let index = code.indexOf('(', at);
  for (let parens = 0; index < code.length; index += 1) {
    if (code[index] === '(') parens += 1;
    else if (code[index] === ')' && --parens === 0) break;
  }
  const open = code.indexOf('{', index);
  for (let braces = 0, end = open; end < code.length; end += 1) {
    if (code[end] === '{') braces += 1;
    else if (code[end] === '}' && --braces === 0) return [open, end];
  }
  assert.fail(`the body of ${name} closes`);
}

function lineOf(source: string, offset: number): number {
  return source.slice(0, offset).split('\n').length;
}

describe('the scan itself', () => {
  test('it reads every module of the core, and blanks comments and strings without moving the code', () => {
    assert.ok(files.length >= 12, `found ${files.join(', ')}`);
    for (const file of ['index.ts', 'session.ts', 'windowTree.ts', 'persistence.ts']) assert.ok(files.includes(file), file);
    for (const [file, source] of sources) {
      const code = codeOf(source, false);
      assert.equal(code.length, source.length, file);
      assert.deepEqual(code.split('\n').length, source.split('\n').length, file);
    }
    const sample = 'const a = 1; // document\n/* window.x */ const b = `x ${ { c: "navigator" }.c } y`; const d = \'HTMLElement\';';
    const masked = codeOf(sample, false);
    assert.doesNotMatch(masked, /document|window|navigator|HTMLElement/);
    assert.match(masked, /const a = 1;/);
    assert.match(masked, /const b = `/);
    assert.match(masked, /\{ c: " +" \}\.c/);
    assert.match(masked, /const d = '/);
    assert.match(codeOf(sample, true), /"navigator"/);
  });
});

describe('every core module stands alone', () => {
  test('it imports only its siblings, by a ./name.ts path that exists: no package, no react, nothing outside the directory', () => {
    let seen = 0;
    for (const [file, source] of sources) {
      const code = codeOf(source, true);
      const specifiers: string[] = [];
      for (const match of code.matchAll(/\bfrom\s*(['"])([^'"\n]*)\1/g)) specifiers.push(match[2]!);
      for (const match of code.matchAll(/\bimport\s*(['"])([^'"\n]*)\1/g)) specifiers.push(match[2]!);
      for (const match of code.matchAll(/\bimport\s*\(/g)) {
        const literal = /^import\s*\(\s*(['"])([^'"\n]*)\1\s*\)/.exec(code.slice(match.index));
        assert.ok(literal, `${file}:${lineOf(source, match.index)} imports something not named by a literal path`);
        specifiers.push(literal[2]!);
      }
      assert.doesNotMatch(code, /\brequire\s*\(/, `${file} uses require`);
      for (const specifier of specifiers) {
        assert.match(specifier, /^\.\/[^/]+\.ts$/, `${file} imports ${specifier}`);
        assert.ok(existsSync(path.join(coreDir, path.dirname(file), specifier)), `${file} imports ${specifier}, which is not a core module`);
      }
      seen += specifiers.length;
    }
    assert.ok(seen >= 10, `the scan found ${seen} imports`);
  });

  test('no module names a browser global outside its comments: document, window., navigator, HTMLElement', () => {
    /** What the model's own windows hold: `window.<this>` reads a leaf, not the browser's window. */
    const leafFields = new Set(['type', 'id', 'tabIds', 'activeTabId']);
    const bindsWindow = /\b(?:const|let|var)\s+window\b|[(,]\s*window\s*[),:=]/;
    for (const [file, source] of sources) {
      const code = codeOf(source, false);
      for (const match of code.matchAll(/\b(?:document|navigator|HTMLElement)\b/g)) {
        assert.fail(`${file}:${lineOf(source, match.index)} names ${match[0]}`);
      }
      for (const match of code.matchAll(/\bwindow\s*\??\.\s*([A-Za-z_$][\w$]*)/g)) {
        const where = `${file}:${lineOf(source, match.index)}`;
        assert.ok(bindsWindow.test(code), `${where} reads window.${match[1]} with no window of its own in scope`);
        assert.ok(leafFields.has(match[1]!), `${where} reads window.${match[1]}, which no window of the model has`);
      }
    }
  });

  test('the scan sees the browser names the comments use, and passes over them', () => {
    const persistence = sources.get('persistence.ts')!;
    const inSource = [...persistence.matchAll(/\blocalStorage\b/g)].length;
    const inCode = [...codeOf(persistence, false).matchAll(/\blocalStorage\b/g)].length;
    assert.ok(inSource > inCode && inCode > 0, `localStorage: ${inSource} in the source, ${inCode} in its code`);
    assert.match(sources.get('linkGroups.ts')!, /\bdocument\b/);
  });

  test('localStorage and globalThis are named only inside createLocalStorageStore, which reads globalThis.localStorage', () => {
    for (const [file, source] of sources) {
      const code = codeOf(source, false);
      const uses = [...code.matchAll(/\b(?:localStorage|globalThis)\b/g)];
      if (file !== 'persistence.ts') {
        assert.deepEqual(uses.map((use) => `${file}:${lineOf(source, use.index)} ${use[0]}`), []);
        continue;
      }
      const [open, close] = bodyOf(code, 'createLocalStorageStore');
      for (const use of uses) {
        assert.ok(use.index > open && use.index < close, `persistence.ts:${lineOf(source, use.index)} names ${use[0]} outside createLocalStorageStore`);
      }
      for (const use of code.matchAll(/\bglobalThis\b/g)) {
        assert.match(code.slice(use.index), /^globalThis\s*\.\s*localStorage\b/, `persistence.ts:${lineOf(source, use.index)} reads another global`);
      }
      assert.ok(uses.length > 0, 'the store does read the browser\'s storage');
    }
  });
});

interface ModuleExports {
  readonly values: ReadonlySet<string>;
  readonly types: ReadonlySet<string>;
}

/** The names a module exports, read from its text. */
function exportsOf(file: string): ModuleExports {
  const source = sources.get(file)!;
  const code = codeOf(source, false);
  const values = new Set<string>();
  const types = new Set<string>();
  for (const match of code.matchAll(/\bexport\s+(?:declare\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/g)) values.add(match[1]!);
  for (const match of code.matchAll(/\bexport\s+(?:declare\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/g)) values.add(match[1]!);
  for (const match of code.matchAll(/\bexport\s+(?:declare\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g)) values.add(match[1]!);
  for (const match of code.matchAll(/\bexport\s+(?:declare\s+)?(?:interface|type)\s+([A-Za-z_$][\w$]*)/g)) types.add(match[1]!);
  for (const match of code.matchAll(/\bexport\s+(type\s+)?\{([^}]*)\}/g)) {
    for (const entry of match[2]!.split(',').map((part) => part.trim()).filter(Boolean)) {
      const parts = /^(type\s+)?([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(entry);
      assert.ok(parts, `${file} exports ${entry}`);
      (match[1] !== undefined || parts[1] !== undefined ? types : values).add(parts[3] ?? parts[2]!);
    }
  }
  assert.doesNotMatch(code, /\bexport\s+default\b/, `${file} has a default export, which the index cannot name`);
  assert.doesNotMatch(code, /\bexport\s+\*/, `${file} re-exports a module whole`);
  return { values, types };
}

interface IndexEntry {
  readonly local: string;
  readonly alias: string;
  readonly typeOnly: boolean;
}

/** What `index.ts` re-exports, by the module it names. */
function indexEntries(): ReadonlyMap<string, readonly IndexEntry[]> {
  const code = codeOf(sources.get('index.ts')!, true);
  const byModule = new Map<string, IndexEntry[]>();
  for (const match of code.matchAll(/\bexport\s+(type\s+)?\{([^}]*)\}\s*from\s*(['"])([^'"]+)\3/g)) {
    const module = match[4]!.replace(/^\.\//, '');
    const entries = byModule.get(module) ?? [];
    for (const entry of match[2]!.split(',').map((part) => part.trim()).filter(Boolean)) {
      const parts = /^(type\s+)?([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(entry);
      assert.ok(parts, `index.ts re-exports ${entry}`);
      entries.push({ local: parts[2]!, alias: parts[3] ?? parts[2]!, typeOnly: match[1] !== undefined || parts[1] !== undefined });
    }
    byModule.set(module, entries);
  }
  assert.doesNotMatch(code, /\bexport\s+\*/, 'the index names every export, never a module whole');
  return byModule;
}

const TEST_ONLY = new Set(['resetWindowIdCounterForTests', 'resetTabIdCounterForTests']);

describe('src/core/index.ts exports the whole core', () => {
  const modules = files.filter((file) => file !== 'index.ts');

  test('what a module exports, read from its text, is what it exports when loaded', async () => {
    for (const file of modules) {
      const loaded = (await import(pathToFileURL(path.join(coreDir, file)).href)) as Record<string, unknown>;
      assert.deepEqual([...exportsOf(file).values].sort(), Object.keys(loaded).sort(), file);
    }
  });

  test('every exported name of every other module is re-exported, values as values, but the two reset helpers', () => {
    const entries = indexEntries();
    let names = 0;
    for (const file of modules) {
      const { values, types } = exportsOf(file);
      const reexported = entries.get(file) ?? [];
      for (const name of [...values, ...types]) {
        if (TEST_ONLY.has(name)) continue;
        const entry = reexported.find((candidate) => candidate.local === name);
        assert.ok(entry, `${file} exports ${name}, which index.ts does not`);
        if (values.has(name)) assert.equal(entry.typeOnly, false, `${name} of ${file} is a value, re-exported as a type only`);
        names += 1;
      }
      for (const entry of reexported) {
        assert.ok(values.has(entry.local) || types.has(entry.local), `index.ts re-exports ${entry.local} from ${file}, which does not export it`);
      }
    }
    for (const module of entries.keys()) assert.ok(modules.includes(module), `index.ts re-exports from ${module}, which is no core module`);
    assert.ok(names > 80, `the scan found ${names} names`);
  });

  test('the reset helpers stay out of the index', async () => {
    const reexported = [...indexEntries().values()].flat().flatMap((entry) => [entry.local, entry.alias]);
    for (const name of TEST_ONLY) assert.ok(!reexported.includes(name), name);
    const index = (await import('../src/core/index.ts')) as Record<string, unknown>;
    for (const name of TEST_ONLY) assert.equal(Object.hasOwn(index, name), false, name);
  });

  test('loaded, each name the index gives is the module\'s own value, under the name the index gives it', async () => {
    const index = (await import('../src/core/index.ts')) as Record<string, unknown>;
    const given = new Set<string>();
    for (const [file, entries] of indexEntries()) {
      const loaded = (await import(pathToFileURL(path.join(coreDir, file)).href)) as Record<string, unknown>;
      for (const entry of entries) {
        if (entry.typeOnly) continue;
        assert.ok(Object.hasOwn(index, entry.alias), entry.alias);
        assert.equal(index[entry.alias], loaded[entry.local], `${entry.alias} is ${file}'s ${entry.local}`);
        given.add(entry.alias);
      }
    }
    assert.deepEqual(Object.keys(index).sort(), [...given].sort());
  });
});

const srcDir = fileURLToPath(new URL('../src/', import.meta.url));

/** Every script under `src/`, by its path relative to that directory. */
const srcFiles = readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.(?:[cm]?[jt]s|[jt]sx)$/.test(file) && statSync(path.join(srcDir, file)).isFile())
  .map((file) => file.split(path.sep).join('/'))
  .sort();

const REACT = /^react(?:-dom)?(?:\/.*)?$/;

/**
 * The plain modules of the React layer: no JSX and no React at run time, so a program (and these
 * tests) can import them under Node as they are.
 */
const PLAIN_REACT_MODULES = new Set(['react/types.ts', 'react/linkedStore.ts', 'react/bottomBarFit.ts']);

/** Whether a file may load React at run time: the components and hooks, and nothing else. */
function mayLoadReact(file: string): boolean {
  return (file.startsWith('react/') && !PLAIN_REACT_MODULES.has(file)) || file.startsWith('vanilla/');
}

interface ReactImport {
  readonly line: number;
  readonly specifier: string;
  readonly typeOnly: boolean;
}

/**
 * Every place a file names React or React DOM as a module. Only `import type` and `export type`
 * are type-only: an `import { type X } from 'react'` still loads the module once the types are
 * stripped, and so does a bare `import 'react'`, a dynamic `import('react')` or a `require`.
 */
function reactImportsOf(source: string): ReactImport[] {
  const code = codeOf(source, true);
  const found: ReactImport[] = [];
  for (const match of code.matchAll(/\bfrom\s*(['"])([^'"\n]+)\1/g)) {
    if (!REACT.test(match[2]!)) continue;
    const before = code.slice(0, match.index);
    const keyword = [...before.matchAll(/\b(?:import|export)\b/g)].at(-1);
    assert.ok(keyword, `a from clause at line ${lineOf(source, match.index)} with no import or export before it`);
    const typeOnly = /^(?:import|export)\s+type\b(?!\s*,)(?!\s+from\b)/.test(code.slice(keyword.index));
    found.push({ line: lineOf(source, match.index), specifier: match[2]!, typeOnly });
  }
  for (const match of code.matchAll(/\b(?:import|require)\s*\(?\s*(['"])([^'"\n]+)\1/g)) {
    if (REACT.test(match[2]!)) found.push({ line: lineOf(source, match.index), specifier: match[2]!, typeOnly: false });
  }
  return found;
}

describe('React stays with the components and hooks', () => {
  test('every .tsx file is under src/react/ or src/vanilla/', () => {
    const tsx = srcFiles.filter((file) => file.endsWith('.tsx'));
    assert.ok(tsx.length > 0, 'the scan finds the components');
    assert.deepEqual(tsx.filter((file) => !file.startsWith('react/') && !file.startsWith('vanilla/')), []);
  });

  test('the scan tells a value import from a type-only one', () => {
    assert.deepEqual(reactImportsOf("import type { ComponentType } from 'react';"), [{ line: 1, specifier: 'react', typeOnly: true }]);
    assert.deepEqual(reactImportsOf("export type { ReactNode } from 'react';"), [{ line: 1, specifier: 'react', typeOnly: true }]);
    for (const statement of [
      "import { useState } from 'react';",
      "import { type ReactNode } from 'react';",
      "import React from 'react';",
      "import * as ReactDom from 'react-dom/client';",
      "import 'react';",
      "const lazy = import('react-dom');",
      "export { useState } from 'react';",
      "import {\n  useEffect,\n  type ReactNode,\n} from 'react';",
    ]) {
      assert.deepEqual(reactImportsOf(statement).map((found) => found.typeOnly), [false], statement);
    }
    assert.deepEqual(reactImportsOf("import { sameValue } from './equality.ts'; // from 'react'"), []);
    const desk = srcFiles.find((file) => file === 'react/Desk.tsx');
    assert.ok(desk, 'the desk component is there to scan');
    assert.ok(reactImportsOf(readFileSync(path.join(srcDir, desk), 'utf8')).some((found) => !found.typeOnly), 'the desk loads React');
  });

  test('no file but the components and hooks loads React or React DOM; a type-only import is fine', () => {
    const offenders: string[] = [];
    let typeOnly = 0;
    for (const file of srcFiles) {
      for (const found of reactImportsOf(readFileSync(path.join(srcDir, file), 'utf8'))) {
        if (found.typeOnly) typeOnly += 1;
        else if (!mayLoadReact(file)) offenders.push(`src/${file}:${found.line} imports a value from ${found.specifier}`);
      }
    }
    assert.deepEqual(offenders, []);
    assert.ok(typeOnly > 0, 'the scan sees the type-only imports, react/types.ts among them');
    for (const file of PLAIN_REACT_MODULES) assert.ok(srcFiles.includes(file), `${file} is there to be held to the rule`);
  });

  test('loaded, the core, the locales and the plain React modules resolve neither React nor React DOM', async () => {
    for (const module of ['core/index.ts', 'locales/index.ts', ...PLAIN_REACT_MODULES]) {
      await import(pathToFileURL(path.join(srcDir, module)).href);
    }
    assert.ok(resolved.some((specifier) => specifier.endsWith('/react/types.ts')), 'the hook saw the modules load');
    assert.deepEqual(resolved.filter((specifier) => REACT.test(specifier)), []);
  });
});
