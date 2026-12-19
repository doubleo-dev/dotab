/**
 * Open intents (`src/core/openIntent.ts`): a location resolves to the intent to open one tab type,
 * through the program's fixed paths or the generic `<prefix><tabTypeId>` form, with the query
 * string handed back as plain parameters. A pure function of `(pathname, search)`, no router.
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { resolveOpenIntent, type OpenIntentOptions } from '../src/core/openIntent.ts';
import { TYPES } from './helpers/types.ts';

/** The program's fixed paths: bookmarks people keep, each naming the type it opens. */
const PATHS = {
  '/notes': 'notes',
  '/diary': 'calendar',
  '/inbox': 'mail',
  '/reports': 'reports',
} as const;

const OPTIONS: OpenIntentOptions = { types: TYPES, paths: PATHS };

/** The parameters as an ordinary object, for comparing whatever prototype the answer has. */
function plain(params: Readonly<Record<string, string>> | undefined): Record<string, string> {
  return { ...params };
}

describe('the fixed paths', () => {
  test('every fixed path resolves to its tab type with no parameters', () => {
    for (const [path, typeId] of Object.entries(PATHS)) {
      const intent = resolveOpenIntent(path, '', OPTIONS);
      assert.equal(intent?.typeId, typeId, path);
      assert.deepEqual(plain(intent?.params), {}, path);
    }
  });

  test('a trailing slash, or several, does not change the resolution', () => {
    assert.equal(resolveOpenIntent('/diary/', '', OPTIONS)!.typeId, 'calendar');
    assert.equal(resolveOpenIntent('/diary///', '', OPTIONS)!.typeId, 'calendar');
  });

  test('a fixed path whose type is not registered resolves to null', () => {
    assert.equal(resolveOpenIntent('/gone', '', { types: TYPES, paths: { '/gone': 'retired-type' } }), null);
  });

  test('a fixed path wins over the generic form it would otherwise read as', () => {
    const intent = resolveOpenIntent('/open/legacy', '', { types: TYPES, paths: { '/open/legacy': 'notes' } });
    assert.equal(intent?.typeId, 'notes');
  });

  test('a path named like an object\'s built-in key is not a fixed path', () => {
    assert.equal(resolveOpenIntent('/constructor', '', OPTIONS), null);
    assert.equal(resolveOpenIntent('/toString', '', OPTIONS), null);
  });

  test('a fixed path carries the query string\'s parameters too', () => {
    const intent = resolveOpenIntent('/reports', '?document=42', OPTIONS);
    assert.equal(intent!.typeId, 'reports');
    assert.deepEqual(plain(intent!.params), { document: '42' });
  });
});

describe('the generic form', () => {
  test('a registered tab type resolves under the default prefix /open/', () => {
    const intent = resolveOpenIntent('/open/tasks', '', OPTIONS);
    assert.equal(intent?.typeId, 'tasks');
    assert.deepEqual(plain(intent?.params), {});
    assert.equal(resolveOpenIntent('/open/tasks/', '', OPTIONS)?.typeId, 'tasks');
  });

  test('an unknown tab type, an empty one, or one with a further path resolves to null', () => {
    assert.equal(resolveOpenIntent('/open/no-such-type', '', OPTIONS), null);
    assert.equal(resolveOpenIntent('/open/', '', OPTIONS), null);
    assert.equal(resolveOpenIntent('/open/notes/extra', '', OPTIONS), null);
  });

  test('a prefix given replaces the default', () => {
    const options: OpenIntentOptions = { types: TYPES, prefix: '/tab/' };
    assert.equal(resolveOpenIntent('/tab/viewer', '', options)?.typeId, 'viewer');
    assert.equal(resolveOpenIntent('/open/viewer', '', options), null);
  });

  test('with no fixed paths given, only the generic form resolves', () => {
    const options: OpenIntentOptions = { types: TYPES };
    assert.equal(resolveOpenIntent('/notes', '', options), null);
    assert.equal(resolveOpenIntent('/open/notes', '', options)?.typeId, 'notes');
  });
});

describe('the query string\'s parameters', () => {
  test('each parameter comes back by name, decoded', () => {
    const intent = resolveOpenIntent('/open/viewer', '?server=' + encodeURIComponent('http://localhost:8340') + '&document=doc-7', OPTIONS);
    assert.deepEqual(plain(intent!.params), { server: 'http://localhost:8340', document: 'doc-7' });
  });

  test('the last of a repeated parameter wins', () => {
    assert.deepEqual(plain(resolveOpenIntent('/open/viewer', '?page=1&page=2', OPTIONS)!.params), { page: '2' });
  });

  test('an empty value counts as absent, and does not displace a value given before it', () => {
    assert.deepEqual(plain(resolveOpenIntent('/open/viewer', '?server=', OPTIONS)!.params), {});
    assert.deepEqual(plain(resolveOpenIntent('/open/viewer', '?page=1&page=&zoom=', OPTIONS)!.params), { page: '1' });
  });

  test('a search with or without its question mark reads the same', () => {
    assert.deepEqual(plain(resolveOpenIntent('/open/viewer', 'page=3', OPTIONS)!.params), { page: '3' });
  });
});

describe('non-intents', () => {
  test('the desk root resolves to null, whatever the query', () => {
    assert.equal(resolveOpenIntent('/', '', OPTIONS), null);
    assert.equal(resolveOpenIntent('/', '?server=http%3A%2F%2Flocalhost%3A8340', OPTIONS), null);
    assert.equal(resolveOpenIntent('///', '', OPTIONS), null);
  });

  test('the root stays the desk even when the fixed paths name it', () => {
    assert.equal(resolveOpenIntent('/', '', { types: TYPES, paths: { '/': 'notes' } }), null);
  });

  test('an unmapped path resolves to null', () => {
    assert.equal(resolveOpenIntent('/nonsense', '', OPTIONS), null);
    assert.equal(resolveOpenIntent('/opener/notes', '', OPTIONS), null);
  });
});
