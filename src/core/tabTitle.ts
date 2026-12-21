/**
 * What a tab shows on its strip. A tab may carry a title a person gave it; otherwise a tab that
 * shows one named thing takes that thing's name, and every other tab its type's title. Three
 * tabs of one type, open side by side on three files, would otherwise be three tabs nobody can
 * tell apart.
 *
 * The name comes from what the tab's state already holds, so it survives a reload with it.
 *
 * Plain TypeScript with no React, tested under `node --test`.
 */

import type { TabRecord } from './session.ts';

/** What a tab shows on its strip, and whether it is the name of the thing the tab shows. */
export interface TabTitle {
  readonly text: string;
  /**
   * The title is the name of what the tab shows, which may be long: the strip shortens it and
   * keeps the whole name, after the type's title, as its tooltip.
   */
  readonly named: boolean;
}

/**
 * The title of `tab`: its own when a person gave it one, else `name` (the name of the one thing
 * it shows, when its type can say), else `typeTitle`.
 */
export function tabTitle(tab: Pick<TabRecord, 'title'>, typeTitle: string, name: string | null = null): TabTitle {
  if (tab.title !== null && tab.title.trim() !== '') return { text: tab.title, named: false };
  if (name !== null && name.trim() !== '') return { text: name, named: true };
  return { text: typeTitle, named: false };
}

/**
 * The whole name of a tab, as its tooltip gives it. A tab named after what it shows says its kind
 * first ("Viewer: Warehouse handbook"), unless the name already begins with that kind followed by
 * a colon or a space, or is the kind alone ("사업: 초격차26-1" of the type "사업"): then the kind is
 * not said twice. The two are compared without the spaces around them. Any other tab: its title.
 */
export function tabFullName(title: TabTitle, typeTitle: string): string {
  if (!title.named) return title.text;
  const kind = typeTitle.trim();
  const name = title.text.trim();
  if (kind === '') return title.text;
  if (name === kind || name.startsWith(`${kind}:`) || (name.startsWith(kind) && /^\s/u.test(name.slice(kind.length)))) return title.text;
  return `${typeTitle}: ${title.text}`;
}
