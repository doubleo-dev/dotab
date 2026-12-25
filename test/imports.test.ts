/**
 * Every relative import says its file's extension. The build rewrites `./x.ts` to `./x.js`; an
 * import written without one passes the type check and the bundler, and then the built package
 * fails to load under Node. The unit tests load only the plain modules, so the components are
 * held to the rule here, by reading every source as text. (No `enum`, `namespace` or parameter
 * property anywhere is the type check's own to hold: `erasableSyntaxOnly`.)
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function sourcesUnder(directory: string): string[] {
  return readdirSync(join(root, directory)).flatMap((name) => {
    const path = `${directory}/${name}`;
    if (statSync(join(root, path)).isDirectory()) return name === 'dist' || name === 'out' ? [] : sourcesUnder(path);
    return /\.(?:ts|tsx)$/.test(name) && !name.endsWith('.d.ts') ? [path] : [];
  });
}

/** The specifiers a source imports or re-exports from, comments left out. */
function specifiers(file: string): string[] {
  const source = readFileSync(join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  return [
    ...[...source.matchAll(/\bfrom\s+'([^']+)'/g)].map((match) => match[1]!),
    ...[...source.matchAll(/\bimport\s+'([^']+)'/g)].map((match) => match[1]!),
    ...[...source.matchAll(/\bimport\(\s*'([^']+)'\s*\)/g)].map((match) => match[1]!),
  ];
}

describe('relative imports', () => {
  const files = [...sourcesUnder('src'), ...sourcesUnder('demo/src'), ...sourcesUnder('examples'), ...sourcesUnder('test')];

  test('the sources are found: the components among them', () => {
    assert.ok(files.length > 60, `${files.length} files`);
    assert.ok(files.includes('src/react/Desk.tsx') && files.includes('src/vanilla/mountDesk.tsx') && files.includes('src/core/session.ts'));
  });

  test('each ends in the extension of the file it names', () => {
    const bare = files.flatMap((file) =>
      specifiers(file)
        .filter((specifier) => specifier.startsWith('.') && !/\.(?:ts|tsx|css|json)$/.test(specifier))
        .map((specifier) => `${file}: ${specifier}`),
    );
    assert.deepEqual(bare, []);
  });

  test('the library itself imports no stylesheet and nothing but React from outside', () => {
    const foreign = sourcesUnder('src').flatMap((file) =>
      specifiers(file)
        .filter((specifier) => !specifier.startsWith('.') && !['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime'].includes(specifier))
        .map((specifier) => `${file}: ${specifier}`),
    );
    assert.deepEqual(foreign, []);
    const styles = sourcesUnder('src').flatMap((file) => specifiers(file).filter((specifier) => specifier.endsWith('.css')).map((specifier) => `${file}: ${specifier}`));
    assert.deepEqual(styles, []);
  });
});
