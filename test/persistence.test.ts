/**
 * Session persistence (`src/core/persistence.ts`): the pure encoder and the decoder that never
 * throws, the program's guards over its own payloads, forward aliases for renamed tab types, the
 * repair of what decodes, and the two stores.
 */

import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  createLocalStorageStore,
  createMemoryStore,
  decodeSession,
  encodeSession,
  type StorageLike,
} from '../src/core/persistence.ts';
import {
  createDefaultSession,
  openTab,
  renameTab,
  repairSession,
  resetTabIdCounterForTests,
  resizeWindow,
  splitWindowWithTab,
  type Session,
} from '../src/core/session.ts';
import { createLinkGroupWithTab, renameLinkGroup, setTabLinkGroup } from '../src/core/linkGroups.ts';
import { findWindow, listWindows, resetWindowIdCounterForTests, type WindowNode } from '../src/core/windowTree.ts';
import { TYPES } from './helpers/types.ts';
import STORED_BY_460 from './fixtures/stored-by-4.6.0.json' with { type: 'json' };

beforeEach(() => {
  resetTabIdCounterForTests();
  resetWindowIdCounterForTests();
});

/**
 * A nested tree with a resized split, tabs holding states of every JSON kind (an object, an
 * array, a string, a number, nothing), a renamed tab and two link groups, one scoped and one not.
 */
function sampleSession(): Session {
  let session = openTab(createDefaultSession(), { typeId: 'notes', state: { folder: 'inbox', pinned: true, tags: ['a', 'b'] } }, TYPES);
  session = openTab(session, { typeId: 'mail' }, TYPES);
  const firstWindow = listWindows(session.tree)[0]!.id;
  session = splitWindowWithTab(session, {
    windowId: firstWindow,
    direction: 'row',
    typeId: 'viewer',
    state: { document: 'doc-7', page: 3, zoom: 1.5 },
  }, TYPES);
  const secondWindow = listWindows(session.tree)[1]!.id;
  session = splitWindowWithTab(session, {
    windowId: secondWindow,
    direction: 'column',
    placement: 'before',
    typeId: 'viewer',
    state: { document: 'doc-7', page: 9 },
  }, TYPES);
  session = openTab(session, { typeId: 'tasks', state: ['buy milk', { done: false }] }, TYPES);
  session = openTab(session, { typeId: 'calendar', state: '2026-12-19' }, TYPES);
  session = openTab(session, { typeId: 'editor', state: 42 }, TYPES);
  session = renameTab(session, { tabId: session.tabs[0]!.id, title: 'Read later' });
  session = resizeWindow(session, { splitId: session.tree.id, ratio: 0.3 });

  const [, , viewerA, viewerB, , , editor] = session.tabs;
  session = createLinkGroupWithTab(session, { tabId: viewerA!.id, scope: 'doc-7', shared: { cursor: 4096, selection: [10, 20] } });
  session = setTabLinkGroup(session, { tabId: viewerB!.id, groupId: 'lg-1' });
  return createLinkGroupWithTab(session, { tabId: editor!.id, shared: null });
}

/** The sample as stored JSON, with `change` applied to the parsed value first. */
function storedWith(change: (stored: Record<string, unknown> & Session) => unknown): string {
  const stored = JSON.parse(encodeSession(sampleSession())) as Record<string, unknown> & Session;
  return JSON.stringify(change(stored));
}

describe('encodeSession / decodeSession round trip', () => {
  test('a nested tree, states of every kind, a renamed tab and two link groups round-trip exactly', () => {
    const session = sampleSession();
    assert.equal(session.linkGroups.length, 2, 'fixture check: two groups');
    assert.deepEqual(decodeSession(encodeSession(session)), session);
  });

  test('a fresh default session round-trips too', () => {
    const session = createDefaultSession();
    assert.deepEqual(decodeSession(encodeSession(session)), session);
  });

  test('the encoding is plain JSON of the session', () => {
    const session = sampleSession();
    assert.deepEqual(JSON.parse(encodeSession(session)), JSON.parse(JSON.stringify(session)));
  });
});

describe('a payload that held nothing reads as null', () => {
  test('a record whose state key is absent decodes with state null', () => {
    const raw = storedWith((stored) => ({
      ...stored,
      tabs: stored.tabs.map((record, index) => {
        if (index !== 0) return record;
        const { state: _state, ...rest } = record;
        return rest;
      }),
    }));
    const decoded = decodeSession(raw)!;
    assert.ok(decoded);
    assert.equal(decoded.tabs[0]!.state, null);
    assert.ok(Object.hasOwn(decoded.tabs[0]!, 'state'));
    const stored = JSON.parse(raw) as Session;
    assert.deepEqual(decoded.tabs.slice(1), stored.tabs.slice(1));
  });

  test('a tab that held undefined goes through JSON and comes back holding null', () => {
    const session = openTab(createDefaultSession(), { typeId: 'notes', state: { folder: 'inbox' } }, TYPES);
    const held: Session = { ...session, tabs: [{ ...session.tabs[0]!, state: undefined }] };
    assert.equal(decodeSession(encodeSession(held))!.tabs[0]!.state, null);
  });

  test('a group whose shared key is absent decodes with shared null', () => {
    const raw = storedWith((stored) => ({
      ...stored,
      linkGroups: stored.linkGroups.map((linkGroup) => {
        const { shared: _shared, ...rest } = linkGroup;
        return rest;
      }),
    }));
    const decoded = decodeSession(raw)!;
    assert.ok(decoded);
    assert.deepEqual(decoded.linkGroups.map((linkGroup) => linkGroup.shared), [null, null]);
  });
});

describe('the program\'s guards over its own payloads', () => {
  const isFolderState = (value: unknown): value is { folder: string } =>
    typeof value === 'object' && value !== null && typeof (value as { folder?: unknown }).folder === 'string';

  test('a guard that accepts every tab\'s state lets the session decode, and is asked with each tab\'s type', () => {
    const session = sampleSession();
    const asked: [unknown, string][] = [];
    const decoded = decodeSession(encodeSession(session), {
      isTabState: (value, typeId): value is unknown => {
        asked.push([value, typeId]);
        return true;
      },
    });
    assert.deepEqual(decoded, session);
    assert.deepEqual(asked.map(([, typeId]) => typeId), session.tabs.map((record) => record.typeId));
    assert.deepEqual(asked.map(([value]) => value), session.tabs.map((record) => record.state));
  });

  test('a state the guard refuses refuses the whole session: null', () => {
    const raw = encodeSession(sampleSession());
    const onlyFolders = (value: unknown, typeId: string): value is unknown => typeId !== 'notes' || isFolderState(value);
    assert.ok(decodeSession(raw, { isTabState: onlyFolders }), 'fixture check: the notes tab holds a folder');
    const broken = storedWith((stored) => ({
      ...stored,
      tabs: stored.tabs.map((record) => (record.typeId === 'notes' ? { ...record, state: { folder: 7 } } : record)),
    }));
    assert.equal(decodeSession(broken, { isTabState: onlyFolders }), null);
    assert.equal(decodeSession(raw, { isTabState: (_value, _typeId): _value is unknown => false }), null);
  });

  test('a group\'s shared state the guard refuses refuses the session; one it accepts decodes', () => {
    const session = sampleSession();
    const raw = encodeSession(session);
    const asked: unknown[] = [];
    const accepted = decodeSession(raw, {
      isShared: (value): value is unknown => {
        asked.push(value);
        return true;
      },
    });
    assert.deepEqual(accepted, session);
    assert.deepEqual(asked, session.linkGroups.map((linkGroup) => linkGroup.shared));
    assert.equal(decodeSession(raw, { isShared: (value): value is unknown => value === null }), null);
  });

  test('without guards any JSON value is taken', () => {
    const raw = storedWith((stored) => ({
      ...stored,
      tabs: stored.tabs.map((record, index) => (index === 0 ? { ...record, state: [[1, { deep: [true] }], 'x'] } : record)),
    }));
    assert.deepEqual(decodeSession(raw)!.tabs[0]!.state, [[1, { deep: [true] }], 'x']);
  });
});

describe('renamed tab types decode forward', () => {
  /**
   * One session used as both the stored bytes under the type's OLD id and the expectation: the
   * fixture advances the id counters, so two calls would differ by their ids alone and prove
   * nothing about the alias.
   */
  function storedBeforeRename(): { readonly raw: string; readonly original: Session } {
    const original = sampleSession();
    const stored = {
      ...original,
      tabs: original.tabs.map((record, index) => (index === 0 ? { ...record, typeId: 'memo' } : record)),
    };
    return { raw: JSON.stringify(stored), original };
  }

  test('a tab persisted under the old id opens as the type it became', () => {
    const decoded = decodeSession(storedBeforeRename().raw, { renamedTabTypes: { memo: 'notes' } });
    assert.ok(decoded, 'an old session must still decode, never be dropped');
    assert.equal(decoded.tabs[0]?.typeId, 'notes');
    assert.ok(!decoded.tabs.some((record) => record.typeId === 'memo'));
  });

  test('the aliased tab keeps its state, id and every other field intact', () => {
    const { raw, original } = storedBeforeRename();
    const decoded = decodeSession(raw, { renamedTabTypes: { memo: 'notes' } });
    assert.ok(decoded);
    assert.deepEqual(decoded.tabs[0], original.tabs[0], 'only the type name moved');
    assert.deepEqual(decoded.tree, original.tree, 'and the desk layout is untouched');
    assert.deepEqual(decoded.linkGroups, original.linkGroups);
    assert.deepEqual(decoded.tabs.slice(1), original.tabs.slice(1), 'no other tab is touched');
  });

  test('the guard is asked about the tab under the type it opens as', () => {
    const asked: string[] = [];
    decodeSession(storedBeforeRename().raw, {
      renamedTabTypes: { memo: 'notes' },
      isTabState: (_value, typeId): _value is unknown => {
        asked.push(typeId);
        return true;
      },
    });
    assert.equal(asked[0], 'notes');
  });

  test('a session naming no renamed type decodes unchanged; without the alias the old id stays', () => {
    const session = sampleSession();
    assert.deepEqual(decodeSession(encodeSession(session), { renamedTabTypes: { memo: 'notes' } }), session);
    assert.equal(decodeSession(storedBeforeRename().raw)!.tabs[0]!.typeId, 'memo');
  });

  test('an alias is an own entry only: a type named like an object\'s built-in key is not renamed', () => {
    const session = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const stored = { ...session, tabs: [{ ...session.tabs[0]!, typeId: 'constructor' }] };
    const decoded = decodeSession(JSON.stringify(stored), { renamedTabTypes: { memo: 'notes' } });
    assert.equal(decoded!.tabs[0]!.typeId, 'constructor');
  });
});

describe('decodeSession rejects malformed input instead of throwing', () => {
  test('invalid JSON', () => {
    assert.equal(decodeSession('{not json'), null);
    assert.equal(decodeSession(''), null);
  });

  test('valid JSON that is not an object', () => {
    assert.equal(decodeSession('"just a string"'), null);
    assert.equal(decodeSession('42'), null);
    assert.equal(decodeSession('null'), null);
    assert.equal(decodeSession('true'), null);
    assert.equal(decodeSession('[]'), null);
  });

  test('a future, unknown or missing version', () => {
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, version: 2 }))), null);
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, version: '1' }))), null);
    assert.equal(decodeSession(storedWith(({ version: _version, ...rest }) => rest)), null);
  });

  test('a tree that is missing or not a window node', () => {
    assert.equal(decodeSession(storedWith(({ tree: _tree, ...rest }) => rest)), null);
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, tree: null }))), null);
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, tree: { ...stored.tree, type: 'tab' } }))), null);
  });

  test('a window node with a bad split direction', () => {
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, tree: { ...stored.tree, direction: 'diagonal' } }))), null);
  });

  test('a split whose ratio is not a finite number, or whose id is not a string', () => {
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, tree: { ...stored.tree, ratio: '0.5' } }))), null);
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, tree: { ...stored.tree, ratio: null } }))), null);
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, tree: { ...stored.tree, id: 3 } }))), null);
  });

  test('a split with a malformed pane, however deep', () => {
    assert.equal(decodeSession(storedWith((stored) => {
      const tree = stored.tree as WindowNode & { second: { second: Record<string, unknown> } };
      return { ...stored, tree: { ...tree, second: { ...tree.second, second: { ...tree.second.second, tabIds: [1] } } } };
    })), null);
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, tree: { ...stored.tree, first: 'window-1' } }))), null);
  });

  test('a leaf whose active tab is not a string or null', () => {
    const session = createDefaultSession();
    assert.equal(decodeSession(JSON.stringify({ ...session, tree: { ...session.tree, activeTabId: 7 } })), null);
  });

  test('a leaf whose strip is not a list of strings, or whose id is not a string', () => {
    const session = createDefaultSession();
    assert.equal(decodeSession(JSON.stringify({ ...session, tree: { ...session.tree, tabIds: 'tab-1' } })), null);
    assert.equal(decodeSession(JSON.stringify({ ...session, tree: { ...session.tree, tabIds: [null] } })), null);
    assert.equal(decodeSession(JSON.stringify({ ...session, tree: { ...session.tree, id: null } })), null);
  });

  test('tabs that are not a list, or a tab record of the wrong shape', () => {
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, tabs: {} }))), null);
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, tabs: [...stored.tabs, 'tab-9'] }))), null);
    for (const change of [{ id: 7 }, { typeId: null }, { title: 3 }]) {
      assert.equal(decodeSession(storedWith((stored) => ({ ...stored, tabs: [{ ...stored.tabs[0]!, ...change }, ...stored.tabs.slice(1)] }))), null, JSON.stringify(change));
    }
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, tabs: stored.tabs.map(({ title: _title, ...rest }) => rest) }))), null, 'a title is null or a string, never absent');
  });

  test('link groups that are not a list, or a link group missing its name or palette index', () => {
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, linkGroups: null }))), null);
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, linkGroups: stored.linkGroups.map(({ name: _name, ...rest }) => rest) }))), null);
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, linkGroups: stored.linkGroups.map(({ paletteIndex: _paletteIndex, ...rest }) => rest) }))), null);
  });

  test('a link group whose id, scope or members are of the wrong kind', () => {
    for (const change of [{ id: 1 }, { scope: 7 }, { members: 'tab-3' }, { members: [3] }, { paletteIndex: 'Amber' }]) {
      assert.equal(decodeSession(storedWith((stored) => ({ ...stored, linkGroups: [{ ...stored.linkGroups[0]!, ...change }] }))), null, JSON.stringify(change));
    }
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, linkGroups: stored.linkGroups.map(({ scope: _scope, ...rest }) => rest) }))), null, 'a scope is null or a string, never absent');
  });

  test('a focused tab id that is not a string or null, or is missing', () => {
    assert.equal(decodeSession(storedWith((stored) => ({ ...stored, focusedTabId: 7 }))), null);
    assert.equal(decodeSession(storedWith(({ focusedTabId: _focusedTabId, ...rest }) => rest)), null);
  });
});

describe('a tree nested past the depth limit', () => {
  /** A chain of `splits` row splits, each holding an empty window first and the rest second. */
  function nested(splits: number): WindowNode {
    let node: WindowNode = { type: 'leaf', id: 'window-deep', tabIds: [], activeTabId: null };
    for (let index = splits; index > 0; index -= 1) {
      node = {
        type: 'split', id: `split-${index}`, direction: 'row', ratio: 0.5,
        first: { type: 'leaf', id: `window-${index}`, tabIds: [], activeTabId: null },
        second: node,
      };
    }
    return node;
  }

  const raw = (tree: WindowNode): string => JSON.stringify({ ...createDefaultSession(), tree });

  test('a tree nested 64 deep decodes; one nested 65 deep is refused', () => {
    assert.ok(decodeSession(raw(nested(64))));
    assert.equal(decodeSession(raw(nested(65))), null);
  });

  test('a tree nested thousands deep is refused without throwing', () => {
    // Written out as text: the encoder is not what is under test, and the text is what storage holds.
    let tree = '{"type":"leaf","id":"window-deep","tabIds":[],"activeTabId":null}';
    for (let index = 20000; index > 0; index -= 1) {
      tree = `{"type":"split","id":"split-${index}","direction":"row","ratio":0.5,`
        + `"first":{"type":"leaf","id":"window-${index}","tabIds":[],"activeTabId":null},"second":${tree}}`;
    }
    const deep = `{"version":1,"tree":${tree},"tabs":[],"linkGroups":[],"focusedTabId":null}`;
    assert.doesNotThrow(() => decodeSession(deep));
    assert.equal(decodeSession(deep), null);
  });
});

describe('what decodes is repaired', () => {
  test('a stored session with a stray strip id, a lost record, a stray group member and a focus on a closed tab decodes sound', () => {
    const session = openTab(openTab(createDefaultSession(), { typeId: 'notes' }, TYPES), { typeId: 'mail' }, TYPES);
    const [notes, mail] = session.tabs;
    const stored = {
      ...session,
      tree: { type: 'leaf', id: 'window-1', tabIds: [notes!.id, 'tab-ghost'], activeTabId: 'tab-ghost' },
      linkGroups: [{ id: 'lg-1', name: 'Amber', paletteIndex: 0, scope: null, members: [mail!.id, 'tab-ghost'], shared: null }],
      focusedTabId: 'tab-closed',
    };
    const decoded = decodeSession(JSON.stringify(stored))!;
    assert.ok(decoded);
    const window = findWindow(decoded.tree, 'window-1')!;
    assert.deepEqual(window.tabIds, [notes!.id, mail!.id], 'the stray id goes; the lost record joins the window');
    assert.equal(window.activeTabId, notes!.id);
    assert.deepEqual(decoded.linkGroups[0]!.members, [mail!.id]);
    assert.equal(decoded.focusedTabId, notes!.id);
    assert.deepEqual(decoded, repairSession(stored as Session));
  });

  test('two records under one id decode as two reachable tabs', () => {
    const session = openTab(createDefaultSession(), { typeId: 'notes' }, TYPES);
    const stored = { ...session, tabs: [...session.tabs, { ...session.tabs[0]!, typeId: 'mail' }] };
    const decoded = decodeSession(JSON.stringify(stored))!;
    const ids = decoded.tabs.map((record) => record.id);
    assert.equal(new Set(ids).size, 2);
    assert.deepEqual([...listWindows(decoded.tree)[0]!.tabIds].sort(), [...ids].sort());
  });
});

describe('createMemoryStore', () => {
  test('nothing is held until a session is saved; a saved one loads back as it was; clear forgets it', () => {
    const store = createMemoryStore();
    assert.equal(store.load(), null);
    const session = sampleSession();
    store.save(session);
    assert.equal(store.load(), session);
    store.clear();
    assert.equal(store.load(), null);
  });

  test('a store made with a session holds it from the start', () => {
    const session = sampleSession();
    assert.equal(createMemoryStore(session).load(), session);
  });
});

/** A `StorageLike` over a map, counting what it is asked. */
function fakeStorage(): StorageLike & { readonly items: Map<string, string>; readonly calls: string[] } {
  const items = new Map<string, string>();
  const calls: string[] = [];
  return {
    items,
    calls,
    getItem(key) {
      calls.push(`get ${key}`);
      return items.get(key) ?? null;
    },
    setItem(key, value) {
      calls.push(`set ${key}`);
      items.set(key, value);
    },
    removeItem(key) {
      calls.push(`remove ${key}`);
      items.delete(key);
    },
  };
}

describe('createLocalStorageStore over a storage handed in', () => {
  test('save writes the encoded session under the key; load decodes it; clear removes it', () => {
    const storage = fakeStorage();
    const store = createLocalStorageStore('desk', { storage });
    const session = sampleSession();
    store.save(session);
    assert.deepEqual([...storage.items.keys()], ['desk']);
    assert.equal(storage.items.get('desk'), encodeSession(session));
    assert.deepEqual(store.load(), session);
    store.clear();
    assert.equal(storage.items.size, 0);
    assert.deepEqual(storage.calls, ['set desk', 'get desk', 'remove desk']);
  });

  test('nothing stored, an empty value or a value that does not decode loads as null', () => {
    const storage = fakeStorage();
    const store = createLocalStorageStore('desk', { storage });
    assert.equal(store.load(), null);
    storage.items.set('desk', '');
    assert.equal(store.load(), null);
    storage.items.set('desk', '{not json');
    assert.equal(store.load(), null);
  });

  test('the decode options are the store\'s: its guards, its aliases, and the repair', () => {
    const storage = fakeStorage();
    const session = openTab(createDefaultSession(), { typeId: 'notes', state: { folder: 'inbox' } }, TYPES);
    storage.items.set('desk', JSON.stringify({ ...session, tabs: [{ ...session.tabs[0]!, typeId: 'memo' }], focusedTabId: 'tab-closed' }));
    const aliased = createLocalStorageStore('desk', { storage, renamedTabTypes: { memo: 'notes' } }).load()!;
    assert.equal(aliased.tabs[0]!.typeId, 'notes');
    assert.equal(aliased.focusedTabId, session.tabs[0]!.id, 'what loads is repaired');
    const guarded = createLocalStorageStore('desk', { storage, isTabState: (_value, _typeId): _value is unknown => false });
    assert.equal(guarded.load(), null);
  });

  test('two stores under two keys keep two sessions', () => {
    const storage = fakeStorage();
    const empty = createDefaultSession();
    const full = sampleSession();
    createLocalStorageStore('left', { storage }).save(empty);
    createLocalStorageStore('right', { storage }).save(full);
    assert.deepEqual(createLocalStorageStore('left', { storage }).load(), empty);
    assert.deepEqual(createLocalStorageStore('right', { storage }).load(), full);
  });
});

describe('createLocalStorageStore over a storage that throws', () => {
  test('every method is best-effort: load answers null, save and clear do nothing, and none throws', () => {
    const refusing: StorageLike = {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('quota'); },
      removeItem() { throw new Error('denied'); },
    };
    const store = createLocalStorageStore('desk', { storage: refusing });
    assert.equal(store.load(), null);
    assert.doesNotThrow(() => store.save(sampleSession()));
    assert.doesNotThrow(() => store.clear());
  });
});

describe('createLocalStorageStore where there is no localStorage', () => {
  let saved: PropertyDescriptor | undefined;

  beforeEach(() => {
    saved = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true, writable: true });
  });

  afterEach(() => {
    if (saved === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
    else Object.defineProperty(globalThis, 'localStorage', saved);
  });

  test('the store is made, loads null, and saves and clears without throwing', () => {
    const store = createLocalStorageStore('desk');
    assert.equal(store.load(), null);
    assert.doesNotThrow(() => store.save(sampleSession()));
    assert.doesNotThrow(() => store.clear());
  });

  test('the storage is looked up at each call, never at creation', () => {
    const store = createLocalStorageStore('desk');
    const storage = fakeStorage();
    Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
    const session = sampleSession();
    store.save(session);
    assert.equal(storage.items.get('desk'), encodeSession(session));
    assert.deepEqual(store.load(), session);
    store.clear();
    assert.equal(storage.items.size, 0);
  });
});

test('a desk goes between 4.6.0 and this version and back: each writes what the other does, letter for letter', () => {
  // The fixture is what 4.6.0 stored of a desk with a link group, and of the same desk with that group
  // renamed and another made: what this version writes after the same is what 4.6.0 reads as its own.
  const read = decodeSession(STORED_BY_460.before)!;
  assert.equal(encodeSession(read), STORED_BY_460.before);
  const renamed = renameLinkGroup(read, { groupId: read.linkGroups[0]!.id, name: '재고' });
  const changed = createLinkGroupWithTab(renamed, { tabId: read.tabs[2]!.id, shared: null });
  assert.equal(encodeSession(changed), STORED_BY_460.after);
  assert.deepEqual(decodeSession(STORED_BY_460.after), changed);
});
