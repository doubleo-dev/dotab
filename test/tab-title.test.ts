/**
 * What a tab shows on its strip (`src/core/tabTitle.ts`): a title a person gave it, else the name
 * of the one thing it shows, else its type's title. Three tabs of one type over three files must
 * not read as three tabs nobody can tell apart.
 */

import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { tabFullName, tabTitle } from '../src/core/tabTitle.ts';
import { createDefaultSession, openTab, renameTab, resetTabIdCounterForTests } from '../src/core/session.ts';
import { resetWindowIdCounterForTests } from '../src/core/windowTree.ts';
import { TYPES } from './helpers/types.ts';

beforeEach(() => {
  resetTabIdCounterForTests();
  resetWindowIdCounterForTests();
});

/** The name a viewer tab's state carries, as a program's type would say it. */
function nameOf(state: unknown): string | null {
  return typeof state === 'object' && state !== null && typeof (state as { name?: unknown }).name === 'string'
    ? (state as { name: string }).name
    : null;
}

describe('a tab\'s title on the strip', () => {
  test('a tab over one named thing is titled with the thing\'s name, marked as a name', () => {
    assert.deepEqual(tabTitle({ title: null }, 'Viewer', 'IMG_0042.JPG'), { text: 'IMG_0042.JPG', named: true });
  });

  test('two tabs of one type over two files are two tabs with two titles', () => {
    let session = createDefaultSession();
    for (const name of ['IMG_0042.JPG', 'notes.txt']) {
      session = openTab(session, { typeId: 'viewer', state: { name } }, TYPES);
    }
    assert.deepEqual(session.tabs.map((record) => tabTitle(record, 'Viewer', nameOf(record.state)).text), ['IMG_0042.JPG', 'notes.txt']);
  });

  test('a tab with no name to give, or a blank one, keeps its type\'s title', () => {
    assert.deepEqual(tabTitle({ title: null }, 'Viewer'), { text: 'Viewer', named: false });
    assert.deepEqual(tabTitle({ title: null }, 'Viewer', null), { text: 'Viewer', named: false });
    assert.deepEqual(tabTitle({ title: null }, 'Viewer', '   '), { text: 'Viewer', named: false });
    const session = openTab(createDefaultSession(), { typeId: 'calendar' }, TYPES);
    assert.deepEqual(tabTitle(session.tabs[0]!, 'Calendar'), { text: 'Calendar', named: false });
  });

  test('a title the tab carries itself comes first, and is not a name', () => {
    let session = openTab(createDefaultSession(), { typeId: 'viewer', state: { name: 'a.bin' } }, TYPES);
    session = renameTab(session, { tabId: session.tabs[0]!.id, title: 'The suspect file' });
    const record = session.tabs[0]!;
    assert.deepEqual(tabTitle(record, 'Viewer', nameOf(record.state)), { text: 'The suspect file', named: false });
  });

  test('a blank title a tab carries counts as none', () => {
    assert.deepEqual(tabTitle({ title: '  ' }, 'Viewer', 'a.bin'), { text: 'a.bin', named: true });
    assert.deepEqual(tabTitle({ title: '' }, 'Viewer'), { text: 'Viewer', named: false });
  });

  test('a title or a name is shown as given, untrimmed', () => {
    assert.deepEqual(tabTitle({ title: ' Mine ' }, 'Viewer', 'a.bin'), { text: ' Mine ', named: false });
    assert.deepEqual(tabTitle({ title: null }, 'Viewer', ' a.bin'), { text: ' a.bin', named: true });
  });
});

describe('tabFullName', () => {
  test('a tab named after what it shows says its kind first', () => {
    assert.equal(tabFullName({ text: 'Warehouse handbook', named: true }, 'Viewer'), 'Viewer: Warehouse handbook');
    assert.equal(tabFullName({ text: '초격차26-1', named: true }, '사업'), '사업: 초격차26-1');
  });

  test('a name that already begins with its kind, by a colon or a space, or is the kind alone, does not say it twice', () => {
    assert.equal(tabFullName({ text: '사업: 초격차26-1', named: true }, '사업'), '사업: 초격차26-1');
    assert.equal(tabFullName({ text: '사업 초격차26-1', named: true }, '사업'), '사업 초격차26-1');
    assert.equal(tabFullName({ text: '  Viewer:Warehouse handbook', named: true }, ' Viewer '), '  Viewer:Warehouse handbook');
    assert.equal(tabFullName({ text: '사업', named: true }, '사업'), '사업');
  });

  test('a name that merely begins with the same letters is another word: the kind is said', () => {
    assert.equal(tabFullName({ text: '사업계획서', named: true }, '사업'), '사업: 사업계획서');
  });

  test('a tab under its own or its type\'s title is that title alone', () => {
    assert.equal(tabFullName({ text: 'Notes', named: false }, 'Notes'), 'Notes');
    assert.equal(tabFullName({ text: 'Monday', named: false }, 'Notes'), 'Monday');
  });
});
