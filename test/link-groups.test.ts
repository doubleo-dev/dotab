/**
 * Link groups (`src/core/linkGroups.ts`): named sets of open tabs that move together. A group
 * holds the state its members share; any member drives it and the others follow; a tab that is
 * not a member cannot. Groups are made on demand, named from the palette, renamed by a person and
 * pruned when their last member leaves; two over the same thing are allowed.
 */

import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  canJoinLinkGroup,
  createLinkGroupWithTab,
  driveLinkGroup,
  linkGroupOf,
  pruneEmptyLinkGroups,
  renameLinkGroup,
  rescopeLinkGroup,
  setTabLinkGroup,
  updateLinkGroup,
} from '../src/core/linkGroups.ts';
import { LINK_GROUP_PALETTE } from '../src/core/palette.ts';
import {
  createDefaultSession,
  findTab,
  openTab,
  resetTabIdCounterForTests,
  type LinkGroup,
  type Session,
} from '../src/core/session.ts';
import { resetWindowIdCounterForTests } from '../src/core/windowTree.ts';
import { decodeSession, encodeSession } from '../src/core/persistence.ts';
import { TYPES } from './helpers/types.ts';

beforeEach(() => {
  resetTabIdCounterForTests();
  resetWindowIdCounterForTests();
});

/** A session with `count` viewer tabs open, `tab-1` … `tab-N`, each over the document given. */
function withViewers(count: number, document = 'doc-1'): Session {
  let session = createDefaultSession();
  for (let index = 0; index < count; index += 1) {
    session = openTab(session, { typeId: 'viewer', state: { document, page: index } }, TYPES);
  }
  return session;
}

function group(id: string, members: readonly string[], extra: Partial<LinkGroup> = {}): LinkGroup {
  return { id, name: 'Amber', paletteIndex: 0, scope: 'doc-1', members, shared: null, ...extra };
}

describe('linkGroupOf', () => {
  test('the group holding a tab, or null for a tab linked to none', () => {
    const amber = group('lg-1', ['tab-1']);
    const session: Session = { ...withViewers(2), linkGroups: [amber] };
    assert.equal(linkGroupOf(session, 'tab-1'), amber);
    assert.equal(linkGroupOf(session, 'tab-2'), null);
  });
});

describe('canJoinLinkGroup', () => {
  test('a group scoped to one thing takes tabs over that thing alone', () => {
    const scoped = group('lg-1', [], { scope: 'doc-1' });
    assert.equal(canJoinLinkGroup(scoped, 'doc-1'), true);
    assert.equal(canJoinLinkGroup(scoped, 'doc-2'), false);
    assert.equal(canJoinLinkGroup(scoped, null), false);
  });

  test('an unscoped group takes any tab, over something or over nothing', () => {
    const open = group('lg-1', [], { scope: null });
    assert.equal(canJoinLinkGroup(open, 'doc-1'), true);
    assert.equal(canJoinLinkGroup(open, 'doc-2'), true);
    assert.equal(canJoinLinkGroup(open, null), true);
  });

  test('two groups over the same thing both take a tab over it', () => {
    const first = group('lg-1', [], { scope: 'doc-1' });
    const second = group('lg-2', [], { scope: 'doc-1', name: 'Cyan', paletteIndex: 1 });
    assert.ok(canJoinLinkGroup(first, 'doc-1'));
    assert.ok(canJoinLinkGroup(second, 'doc-1'));
  });
});

describe('setTabLinkGroup: membership', () => {
  test('a tab joins a named group, moves between groups, and leaves with null — pruning what it empties', () => {
    const amber = group('lg-1', ['tab-2']);
    const cyan = group('lg-2', [], { name: 'Cyan', paletteIndex: 1 });
    const session: Session = { ...withViewers(2), linkGroups: [amber, cyan] };

    const joined = setTabLinkGroup(session, { tabId: 'tab-1', groupId: 'lg-2' });
    assert.deepEqual(joined.linkGroups.find((linkGroup) => linkGroup.id === 'lg-2')!.members, ['tab-1']);
    assert.equal(linkGroupOf(joined, 'tab-1')!.id, 'lg-2');

    const moved = setTabLinkGroup(joined, { tabId: 'tab-1', groupId: 'lg-1' });
    assert.deepEqual(moved.linkGroups.map((linkGroup) => linkGroup.id), ['lg-1']);
    assert.deepEqual(moved.linkGroups[0]!.members, ['tab-2', 'tab-1']);

    const left = setTabLinkGroup(moved, { tabId: 'tab-1', groupId: null });
    assert.deepEqual(left.linkGroups[0]!.members, ['tab-2']);
    assert.equal(linkGroupOf(left, 'tab-1'), null);
  });

  test('the last member leaving prunes the group from the session', () => {
    const session: Session = { ...withViewers(1), linkGroups: [group('lg-1', ['tab-1'])] };
    assert.deepEqual(setTabLinkGroup(session, { tabId: 'tab-1', groupId: null }).linkGroups, []);
  });

  test('an unknown group, the group the tab is already in, and leaving no group are no-ops returning the same reference', () => {
    const session: Session = { ...withViewers(2), linkGroups: [group('lg-1', ['tab-1'])] };
    assert.equal(setTabLinkGroup(session, { tabId: 'tab-1', groupId: 'lg-9' }), session);
    assert.equal(setTabLinkGroup(session, { tabId: 'tab-1', groupId: 'lg-1' }), session);
    assert.equal(setTabLinkGroup(session, { tabId: 'tab-2', groupId: null }), session);
  });

  test('a tab that is not open is refused: a no-op returning the same reference', () => {
    const session: Session = { ...withViewers(1), linkGroups: [group('lg-1', ['tab-1'])] };
    assert.equal(setTabLinkGroup(session, { tabId: 'tab-9', groupId: 'lg-1' }), session);
    assert.equal(setTabLinkGroup(session, { tabId: 'tab-9', groupId: null }), session);
  });
});

describe('createLinkGroupWithTab', () => {
  test('a created group holds the tab alone, over the scope given, from the shared state given', () => {
    const session = withViewers(1);
    const created = createLinkGroupWithTab(session, { tabId: 'tab-1', scope: 'doc-1', shared: { page: 0 } });
    assert.deepEqual(created.linkGroups, [
      { id: 'lg-1', name: 'Amber', paletteIndex: 0, scope: 'doc-1', members: ['tab-1'], shared: { page: 0 } },
    ]);
  });

  test('with no scope given the group is open to any tab', () => {
    const created = createLinkGroupWithTab(withViewers(1), { tabId: 'tab-1', shared: null });
    assert.equal(created.linkGroups[0]!.scope, null);
  });

  test('a created group takes the next lg-N id past the highest in use, ignoring ids of another form', () => {
    const amber = group('lg-7', ['tab-2']);
    const imported = group('imported-group', ['tab-3'], { name: 'Group 1', paletteIndex: 3 });
    const session: Session = { ...withViewers(3), linkGroups: [amber, imported] };

    const created = createLinkGroupWithTab(session, { tabId: 'tab-1', scope: 'doc-1', shared: null });
    const fresh = created.linkGroups[created.linkGroups.length - 1]!;
    assert.equal(fresh.id, 'lg-8');
    assert.deepEqual(fresh.members, ['tab-1']);
    assert.notEqual(fresh.name, amber.name);
  });

  test('creating a group moves the tab out of its old one, pruning it when emptied, and never reuses the emptied id', () => {
    const session: Session = { ...withViewers(1), linkGroups: [group('lg-1', ['tab-1'])] };
    const created = createLinkGroupWithTab(session, { tabId: 'tab-1', scope: 'doc-1', shared: null });
    assert.equal(created.linkGroups.length, 1);
    assert.equal(created.linkGroups[0]!.id, 'lg-2');
    assert.deepEqual(created.linkGroups[0]!.members, ['tab-1']);
  });

  test('an old group the tab leaves that keeps other members stays, without the tab', () => {
    const session: Session = { ...withViewers(2), linkGroups: [group('lg-1', ['tab-1', 'tab-2'])] };
    const created = createLinkGroupWithTab(session, { tabId: 'tab-1', scope: 'doc-1', shared: null });
    assert.deepEqual(created.linkGroups.map((linkGroup) => [linkGroup.id, linkGroup.members]), [['lg-1', ['tab-2']], ['lg-2', ['tab-1']]]);
  });

  test('a tab that is not open is refused: a no-op returning the same reference', () => {
    const session = withViewers(1);
    assert.equal(createLinkGroupWithTab(session, { tabId: 'tab-9', scope: 'doc-1', shared: null }), session);
  });
});

describe('naming from the palette', () => {
  test('groups are named from the palette in order, unbounded in count, recycling past its end with the recycled tint', () => {
    let session = withViewers(10);
    for (let index = 1; index <= 10; index += 1) {
      session = createLinkGroupWithTab(session, { tabId: `tab-${index}`, scope: 'doc-1', shared: null });
    }
    const groups = session.linkGroups;
    assert.equal(groups.length, 10);
    assert.deepEqual(groups.slice(0, 8).map((linkGroup) => linkGroup.name), [...LINK_GROUP_PALETTE]);
    assert.deepEqual(groups.slice(0, 8).map((linkGroup) => linkGroup.paletteIndex), [0, 1, 2, 3, 4, 5, 6, 7]);
    assert.equal(new Set(groups.map((linkGroup) => linkGroup.name)).size, 10);
    assert.equal(groups[8]!.name, 'Amber 2');
    assert.equal(groups[8]!.paletteIndex, 0);
    assert.equal(groups[9]!.name, 'Cyan 2');
    assert.equal(groups[9]!.paletteIndex, 1);
  });

  test('a name a rename freed is given again first', () => {
    let session = createLinkGroupWithTab(withViewers(2), { tabId: 'tab-1', shared: null });
    session = renameLinkGroup(session, { groupId: 'lg-1', name: 'Left half' });
    session = createLinkGroupWithTab(session, { tabId: 'tab-2', shared: null });
    assert.equal(session.linkGroups[1]!.name, 'Amber');
  });
});

describe('naming in the interface\'s language', () => {
  const KOREAN = ['호박', '하늘', '보라', '연두', '장미', '회색', '청록', '산호'];

  test('a group made with the names of a language is named in it, with the tint of the same place', () => {
    let session = createLinkGroupWithTab(withViewers(2), { tabId: 'tab-1', shared: null, names: KOREAN });
    session = createLinkGroupWithTab(session, { tabId: 'tab-2', shared: null, names: KOREAN });
    assert.deepEqual(session.linkGroups.map((linkGroup) => [linkGroup.name, linkGroup.paletteIndex]), [['호박', 0], ['하늘', 1]]);
  });

  test('a group made before the language changed keeps its name, and its name and tint are passed over in the new language', () => {
    let session = createLinkGroupWithTab(withViewers(2), { tabId: 'tab-1', shared: null });
    session = createLinkGroupWithTab(session, { tabId: 'tab-2', shared: null, names: KOREAN });
    assert.deepEqual(session.linkGroups.map((linkGroup) => [linkGroup.name, linkGroup.paletteIndex]), [['Amber', 0], ['하늘', 1]]);
  });

  test('past the eighth, a language\'s names recycle with a number as the English do', () => {
    let session = withViewers(9);
    for (let index = 1; index <= 9; index += 1) session = createLinkGroupWithTab(session, { tabId: `tab-${index}`, shared: null, names: KOREAN });
    assert.deepEqual([session.linkGroups[8]!.name, session.linkGroups[8]!.paletteIndex], ['호박 2', 0]);
  });

  test("a palette of the program's own gives its names and as many tints as it has entries, the least held first, whatever its groups are called", () => {
    const make = (count: number, palette: readonly string[], from: Session) => {
      let session = from;
      for (const tab of session.tabs.filter((record) => !session.linkGroups.some((held) => held.members.includes(record.id))).slice(0, count)) session = createLinkGroupWithTab(session, { tabId: tab.id, shared: null, palette });
      return session;
    };
    const drawn = (session: Session) => session.linkGroups.map((linkGroup) => [linkGroup.name, linkGroup.paletteIndex]);
    assert.deepEqual(drawn(make(5, ['Red', 'Blue'], withViewers(5))), [['Red', 0], ['Blue', 1], ['Red 2', 0], ['Blue 2', 1], ['Red 3', 0]]);
    assert.deepEqual(drawn(make(3, ['Red', 'Blue'], make(1, ['빨강', '파랑'], withViewers(4)))), [['빨강', 0], ['Blue', 1], ['Red 2', 0], ['Blue 2', 1]], 'one made in another language holds its tint');
    const both = make(2, ['Red', 'Blue'], withViewers(3));
    const blueAlone: Session = { ...both, linkGroups: both.linkGroups.slice(1) };
    assert.deepEqual(drawn(make(1, ['Red', 'Blue'], blueAlone)), [['Blue', 1], ['Red', 0]], 'a tint its group has left is the next');
    const twice = make(4, ['Red', 'Red', 'Blue'], withViewers(4));
    assert.deepEqual(drawn(twice), [['Red', 0], ['Red 2', 1], ['Blue', 2], ['Red 3', 0]], 'one name twice keeps both tints');
    const [tab] = withViewers(1).tabs;
    const lone: Session = { ...withViewers(1), tabs: [tab!] };
    assert.equal(createLinkGroupWithTab(lone, { tabId: tab!.id, shared: null, palette: ['Red'], names: [...LINK_GROUP_PALETTE] }).linkGroups[0]!.name, 'Amber', 'names given with the call win');
    assert.equal(createLinkGroupWithTab(lone, { tabId: tab!.id, shared: null, palette: [] }).linkGroups[0]!.name, 'Amber', 'an empty palette is none');
  });

  test('a list that is not eight names long is not a palette: the English names are given', () => {
    const session = createLinkGroupWithTab(withViewers(1), { tabId: 'tab-1', shared: null, names: ['하나', '둘'] });
    assert.equal(session.linkGroups[0]!.name, 'Amber');
  });
});

describe('renameLinkGroup', () => {
  test('a rename sets the name a person gives, trimmed, and keeps the tint', () => {
    const session: Session = { ...withViewers(1), linkGroups: [group('lg-1', ['tab-1'], { paletteIndex: 4 })] };
    const renamed = renameLinkGroup(session, { groupId: 'lg-1', name: '  Left half ' });
    assert.equal(renamed.linkGroups[0]!.name, 'Left half');
    assert.equal(renamed.linkGroups[0]!.paletteIndex, 4);
  });

  test('an unknown group, an unchanged name and an empty name are no-ops returning the same reference', () => {
    const session: Session = { ...withViewers(1), linkGroups: [group('lg-1', ['tab-1'])] };
    assert.equal(renameLinkGroup(session, { groupId: 'lg-9', name: 'Left half' }), session);
    assert.equal(renameLinkGroup(session, { groupId: 'lg-1', name: 'Amber' }), session);
    assert.equal(renameLinkGroup(session, { groupId: 'lg-1', name: ' Amber  ' }), session);
    assert.equal(renameLinkGroup(session, { groupId: 'lg-1', name: '' }), session);
    assert.equal(renameLinkGroup(session, { groupId: 'lg-1', name: '   ' }), session);
  });

  test('a rename touches only the group named', () => {
    const other = group('lg-2', ['tab-2'], { name: 'Cyan', paletteIndex: 1 });
    const session: Session = { ...withViewers(2), linkGroups: [group('lg-1', ['tab-1']), other] };
    const renamed = renameLinkGroup(session, { groupId: 'lg-1', name: 'Left half' });
    assert.equal(renamed.linkGroups[1], other);
  });
});

describe('the group is the single source of truth', () => {
  test('a member drives the shared state and every other member reads it from the group', () => {
    const session: Session = { ...withViewers(3), linkGroups: [group('lg-1', ['tab-1', 'tab-2'])] };
    const driven = driveLinkGroup(session, { tabId: 'tab-1', shared: { offset: 64 } });
    assert.deepEqual(linkGroupOf(driven, 'tab-2')!.shared, { offset: 64 }, 'tab-2 follows');
    assert.equal(linkGroupOf(driven, 'tab-3'), null, 'a tab outside the group has nothing to follow');
    assert.equal(driven.tabs, session.tabs, 'the members\' own records are not touched');
    const back = driveLinkGroup(driven, { tabId: 'tab-2', shared: { offset: 8 } });
    assert.deepEqual(linkGroupOf(back, 'tab-1')!.shared, { offset: 8 }, 'any member drives it');
  });

  test('a tab that is not a member cannot drive the group', () => {
    const session: Session = { ...withViewers(2), linkGroups: [group('lg-1', ['tab-1'])] };
    assert.equal(driveLinkGroup(session, { tabId: 'tab-2', shared: { offset: 64 } }), session);
    assert.equal(driveLinkGroup(session, { tabId: 'stranger', shared: { offset: 64 } }), session);
  });

  test('an equal value is a no-op returning the same reference, whatever the order of its keys', () => {
    const session: Session = { ...withViewers(1), linkGroups: [group('lg-1', ['tab-1'], { shared: { offset: 64, bit: 2 } })] };
    assert.equal(driveLinkGroup(session, { tabId: 'tab-1', shared: { bit: 2, offset: 64 } }), session);
  });

  test('two groups over one scope keep two independent shared states', () => {
    const first = group('lg-1', ['tab-1']);
    const second = group('lg-2', ['tab-2'], { name: 'Cyan', paletteIndex: 1 });
    const session: Session = { ...withViewers(2), linkGroups: [first, second] };
    const driven = driveLinkGroup(session, { tabId: 'tab-1', shared: { offset: 64 } });
    assert.deepEqual(linkGroupOf(driven, 'tab-1')!.shared, { offset: 64 });
    assert.equal(linkGroupOf(driven, 'tab-2')!.shared, null, 'the second group keeps its own');
    assert.equal(driven.linkGroups[1], second);
  });
});

describe('updateLinkGroup', () => {
  test('the update is handed the shared state the group holds now, and its answer drives the group', () => {
    const session: Session = { ...withViewers(2), linkGroups: [group('lg-1', ['tab-1', 'tab-2'], { shared: { offset: 64 } })] };
    const seen: unknown[] = [];
    const updated = updateLinkGroup(session, {
      tabId: 'tab-2',
      update: (shared) => {
        seen.push(shared);
        return { offset: (shared as { offset: number }).offset + 8 };
      },
    });
    assert.deepEqual(seen, [{ offset: 64 }]);
    assert.deepEqual(linkGroupOf(updated, 'tab-1')!.shared, { offset: 72 });
  });

  test('a tab in no group is a no-op that never calls the update; an equal answer is a no-op too', () => {
    const session: Session = { ...withViewers(2), linkGroups: [group('lg-1', ['tab-1'], { shared: { offset: 64 } })] };
    let calls = 0;
    assert.equal(updateLinkGroup(session, { tabId: 'tab-2', update: (shared) => { calls += 1; return shared; } }), session);
    assert.equal(calls, 0);
    assert.equal(updateLinkGroup(session, { tabId: 'tab-1', update: () => ({ offset: 64 }) }), session);
  });
});

describe('rescopeLinkGroup', () => {
  /** Two linked viewers over doc-1 and a third, unlinked. */
  function linkedPair(): Session {
    return { ...withViewers(3), linkGroups: [group('lg-1', ['tab-1', 'tab-2'], { shared: { offset: 64 } })] };
  }

  test('the group turns to another thing: its scope changes and its shared state starts over', () => {
    const session = linkedPair();
    const rescoped = rescopeLinkGroup(session, { tabId: 'tab-2', scope: 'doc-2', shared: { offset: 0 } });
    const moved = rescoped.linkGroups[0]!;
    assert.equal(moved.scope, 'doc-2');
    assert.deepEqual(moved.shared, { offset: 0 });
    assert.deepEqual(moved.members, ['tab-1', 'tab-2']);
    assert.equal(moved.name, 'Amber');
  });

  test('without memberState no tab\'s own state is touched', () => {
    const session = linkedPair();
    const rescoped = rescopeLinkGroup(session, { tabId: 'tab-1', scope: 'doc-2', shared: null });
    assert.equal(rescoped.tabs, session.tabs);
  });

  test('with memberState every member turns together and no other tab moves', () => {
    const session = linkedPair();
    const asked: string[] = [];
    const rescoped = rescopeLinkGroup(session, {
      tabId: 'tab-1',
      scope: 'doc-2',
      shared: { offset: 0 },
      memberState: (record) => {
        asked.push(record.id);
        return { ...(record.state as Record<string, unknown>), document: 'doc-2' };
      },
    });
    assert.deepEqual(asked.sort(), ['tab-1', 'tab-2']);
    assert.deepEqual(findTab(rescoped, 'tab-1')!.state, { document: 'doc-2', page: 0 });
    assert.deepEqual(findTab(rescoped, 'tab-2')!.state, { document: 'doc-2', page: 1 });
    assert.equal(findTab(rescoped, 'tab-3'), findTab(session, 'tab-3'), 'the unlinked tab keeps its record');
  });

  test('a member whose state comes back equal keeps its record', () => {
    const session = linkedPair();
    const rescoped = rescopeLinkGroup(session, {
      tabId: 'tab-1',
      scope: 'doc-2',
      shared: null,
      memberState: (record) => (record.id === 'tab-1' ? { page: 0, document: 'doc-1' } : { document: 'doc-2', page: 1 }),
    });
    assert.equal(findTab(rescoped, 'tab-1'), findTab(session, 'tab-1'));
    assert.deepEqual(findTab(rescoped, 'tab-2')!.state, { document: 'doc-2', page: 1 });
  });

  test('a tab in no group, or an unchanged scope, is a no-op returning the same reference', () => {
    const session = linkedPair();
    assert.equal(rescopeLinkGroup(session, { tabId: 'tab-3', scope: 'doc-2', shared: null }), session);
    assert.equal(rescopeLinkGroup(session, { tabId: 'tab-1', scope: 'doc-1', shared: { offset: 0 }, memberState: () => null }), session);
  });

  test('an unscoped group may be given a scope, and a scoped one may be opened to any tab', () => {
    const session: Session = { ...withViewers(1), linkGroups: [group('lg-1', ['tab-1'], { scope: null })] };
    const scoped = rescopeLinkGroup(session, { tabId: 'tab-1', scope: 'doc-3', shared: null });
    assert.equal(scoped.linkGroups[0]!.scope, 'doc-3');
    const opened = rescopeLinkGroup(scoped, { tabId: 'tab-1', scope: null, shared: null });
    assert.equal(opened.linkGroups[0]!.scope, null);
  });
});

describe('pruneEmptyLinkGroups', () => {
  test('a group whose members all left is pruned, and a persistence round trip does not bring it back', () => {
    let session = createLinkGroupWithTab(withViewers(2), { tabId: 'tab-1', scope: 'doc-1', shared: null });
    session = setTabLinkGroup(session, { tabId: 'tab-2', groupId: 'lg-1' });
    assert.equal(session.linkGroups[0]!.members.length, 2);
    const emptied: Session = { ...session, linkGroups: [{ ...session.linkGroups[0]!, members: [] }] };

    const pruned = pruneEmptyLinkGroups(emptied);
    assert.deepEqual(pruned.linkGroups, []);

    const roundTripped = decodeSession(encodeSession(pruned));
    assert.deepEqual(roundTripped, pruned);
    assert.deepEqual(roundTripped!.linkGroups, []);
  });

  test('a populated group survives, and a session with nothing to prune comes back by reference', () => {
    const populated = group('lg-1', ['tab-1']);
    const session: Session = { ...withViewers(1), linkGroups: [populated] };
    assert.equal(pruneEmptyLinkGroups(session), session);

    const mixed: Session = { ...session, linkGroups: [populated, group('lg-2', [], { scope: 'doc-2', name: 'Cyan', paletteIndex: 1 })] };
    const pruned = pruneEmptyLinkGroups(mixed);
    assert.deepEqual(pruned.linkGroups, [populated]);
    assert.equal(pruned.linkGroups[0], populated);
  });
});
