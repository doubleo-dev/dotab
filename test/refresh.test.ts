/**
 * The tabs in view asked to read again (`src/core/refresh.ts`): which tabs those are, that each is
 * asked once through the program's hook, side by side and within bounds, and what is said of each.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { refreshTabs, tabsInView, type RefreshTab } from '../src/core/refresh.ts';
import type { DeskProps } from '../src/react/index.ts';
import { createDefaultSession, focusTab, openTab, splitWindowWithTab, type Session, type TabRecord } from '../src/core/session.ts';
import { listWindows } from '../src/core/windowTree.ts';

const types = () => ({ id: 'note', title: 'Note', multiInstance: true });
const ids = (tabs: readonly TabRecord[]) => tabs.map((tab) => tab.id);

/** One window with two tabs, the second in front, then a window more for each further one asked. */
function desk(windows: number): Session {
  let session = openTab(openTab(createDefaultSession(), { typeId: 'note' }, types), { typeId: 'note' }, types);
  for (let more = 1; more < windows; more += 1) {
    const last = listWindows(session.tree).at(-1)!;
    session = splitWindowWithTab(session, { windowId: last.id, direction: 'row', typeId: 'note' }, types);
  }
  return session;
}

describe('tabsInView', () => {
  test('the tab in front of each window, one, two or three, and none behind another', () => {
    for (const windows of [1, 2, 3]) {
      const session = desk(windows);
      const fronts = listWindows(session.tree).map((window) => window.activeTabId);
      assert.equal(session.tabs.length, windows + 1);
      assert.deepEqual(ids(tabsInView(session)), fronts);
      assert.ok(!ids(tabsInView(session)).includes(session.tabs[0]!.id), 'the first tab stands behind the second');
    }
  });

  test('a collapsed desk shows one tab: the focused one', () => {
    const session = focusTab(desk(3), { tabId: desk(3).tabs[0]!.id });
    assert.deepEqual(ids(tabsInView(session, { collapsed: true })), [session.focusedTabId]);
  });

  test('an empty window shows none', () => {
    assert.deepEqual(tabsInView(createDefaultSession()), []);
  });
});

describe('refreshTabs', () => {
  const tabs = Array.from({ length: 5 }, (_, at): TabRecord => ({ id: `tab-${at + 1}`, typeId: 'note', title: null, state: null }));

  test('each tab is asked once, and what became of it is told; nothing answered counts as refreshed', async () => {
    const asked: string[] = [];
    const answers: Record<string, RefreshTab> = {
      'tab-1': () => undefined,
      'tab-2': () => Promise.resolve('held'),
      'tab-3': () => { throw new Error('no'); },
      'tab-4': () => Promise.reject(new Error('no')),
      'tab-5': () => Promise.resolve('refreshed'),
    };
    const done = await refreshTabs(tabs, (tab) => { asked.push(tab.id); return answers[tab.id]!(tab); });
    assert.deepEqual(asked, ids(tabs));
    assert.deepEqual(done, { refreshed: ['tab-1', 'tab-5'], held: ['tab-2'], failed: ['tab-3', 'tab-4'] });
  });

  test('they are read side by side, but no more at once than the bound', async () => {
    for (const [atOnce, most] of [[2, 2], [8, 5]] as const) {
      let now = 0;
      let seen = 0;
      await refreshTabs(tabs, async () => {
        now += 1;
        seen = Math.max(seen, now);
        await new Promise((done) => setTimeout(done, 5));
        now -= 1;
      }, { atOnce });
      assert.equal(seen, most);
    }
  });

  test('a tab that never answers counts as failed after the time, and keeps no other waiting', async () => {
    const done = await refreshTabs(tabs, (tab) => (tab.id === 'tab-2' ? new Promise(() => {}) : undefined), { timeout: 20, atOnce: 1 });
    assert.deepEqual(done.failed, ['tab-2']);
    assert.equal(done.refreshed.length, 4);
  });

  test('no tab is no work', async () => {
    assert.deepEqual(await refreshTabs([], () => { throw new Error('asked'); }), { refreshed: [], held: [], failed: [] });
  });
});

test('a hook that answers something else has refreshed its tab', async () => {
  const tabs = tabsInView(desk(1));
  const done = await refreshTabs(tabs, (() => true) as unknown as RefreshTab);
  assert.deepEqual(done, { refreshed: ids(tabs), held: [], failed: [] });
});

test('a tab that timed out is asked again at the next press, and what it answers late is not counted', async () => {
  const [tab] = tabsInView(desk(1));
  let answerLate: (() => void) | undefined;
  const asked = [() => new Promise<void>((done) => { answerLate = done; }), () => undefined];
  const hook: RefreshTab = () => asked.shift()!();
  const first = await refreshTabs([tab!], hook, { timeout: 5 });
  const second = refreshTabs([tab!], hook, { timeout: 1000 });
  answerLate!();
  assert.deepEqual([first.failed, first.refreshed, (await second).refreshed], [[tab!.id], [], [tab!.id]]);
});

test('the desk takes no place for the refresh button, in a variable either', () => {
  const both: { link: Element | null; refresh: Element | null } = { link: null, refresh: null };
  // @ts-expect-error `refresh` is `mountDesk`'s: the desk would draw nothing there, and say nothing.
  const props: Pick<DeskProps, 'outside'> = { outside: both };
  assert.ok(props);
});
