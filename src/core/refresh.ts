/**
 * The tabs a person sees, asked to read what they show again.
 *
 * What a tab shows is the program's, so the program says how one is refreshed (`RefreshTab`); this
 * module says which tabs are asked and gathers what became of each. A tab behind another is never
 * asked: it costs a read nobody sees, and a program that lets a hidden tab rest reads it when it
 * comes forward.
 *
 * Plain TypeScript with no dependency (no React, no DOM), tested directly under `node --test`.
 */
import { projectSession } from './collapse.ts';
import type { Session, TabRecord } from './session.ts';
import { listWindows } from './windowTree.ts';

/**
 * What became of a tab that was asked: it shows what is current; it was left as it is, since it holds
 * something a person has not finished (typed text, an open dialog); or it could not be read.
 */
export type TabRefreshResult = 'refreshed' | 'held' | 'failed';

/**
 * How a program refreshes one tab. Nothing answered, or anything but the three words, counts as
 * `'refreshed'`, a throw or a rejection as `'failed'`. A tab must never lose what a person typed: answer `'held'` and leave it as it is.
 */
export type RefreshTab<S = unknown> = (tab: TabRecord<S>) => TabRefreshResult | void | Promise<TabRefreshResult | void>;

/** The ids of the tabs that were asked, by what became of them. */
export interface RefreshedTabs {
  readonly refreshed: readonly string[];
  readonly held: readonly string[];
  readonly failed: readonly string[];
}

/** How `refreshTabs` asks: how many tabs at once, and how long it waits for one. */
export interface RefreshTabsOptions {
  /** At most this many tabs are read at the same time; the others follow as those end. 8 unless given. */
  readonly atOnce?: number;
  /** A tab that has not answered after this many milliseconds counts as failed. 20,000 unless given. */
  readonly timeout?: number;
}

/**
 * The tabs in front of the desk's windows, in the order the windows are laid out; of a collapsed
 * desk, which shows one strip, the one tab it shows.
 */
export function tabsInView<S, G>(session: Session<S, G>, options: { readonly collapsed?: boolean } = {}): readonly TabRecord<S>[] {
  const { tree } = projectSession(session as Session, { collapsed: options.collapsed === true });
  return listWindows(tree).flatMap((window) => session.tabs.filter((tab) => tab.id === window.activeTabId));
}

async function askOne<S>(tab: TabRecord<S>, refreshTab: RefreshTab<S>, timeout: number): Promise<TabRefreshResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<'failed'>((done) => {
    timer = setTimeout(() => done('failed'), timeout);
  });
  try {
    const answer = await Promise.race([refreshTab(tab), late]);
    return answer === 'held' || answer === 'failed' ? answer : 'refreshed';
  } catch {
    return 'failed';
  } finally {
    clearTimeout(timer);
  }
}

/** Asks each of `tabs` through the program's hook, side by side, and says what became of each. It never rejects. */
export async function refreshTabs<S>(tabs: readonly TabRecord<S>[], refreshTab: RefreshTab<S>, options: RefreshTabsOptions = {}): Promise<RefreshedTabs> {
  const { atOnce = 8, timeout = 20_000 } = options;
  const results: TabRefreshResult[] = [];
  let next = 0;
  async function askInTurn(): Promise<void> {
    while (next < tabs.length) {
      const at = next;
      next += 1;
      results[at] = await askOne(tabs[at]!, refreshTab, timeout);
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.max(1, atOnce), tabs.length) }, askInTurn));
  const having = (result: TabRefreshResult) => tabs.filter((_tab, at) => results[at] === result).map((tab) => tab.id);
  return { refreshed: having('refreshed'), held: having('held'), failed: having('failed') };
}
