import type { ComponentType } from 'react';

import type { TabRecord, TabTypeRule } from '../core/session.ts';

/**
 * A tab type: one kind of surface a person opens inside a window. The registry a program hands
 * the provider is a plain list of these, and nothing else in the program should hand-write a
 * second list of its surfaces.
 *
 * `S` is the shape of the state a tab of this type holds (what it is bound to, how it shows it).
 * Define the registry once, outside any component. While the list keeps its identity the desk
 * renders no surface for it; with a new one on every render every open surface renders again.
 * A registry that must be built anew now and then (its titles in another language) keeps each
 * `load` the same function, a thunk of the module: a surface loaded on demand is kept by that
 * function, and one handed a new function is loaded again and shows "Loading…" meanwhile.
 */
export interface TabTypeDefinition<S = unknown> extends TabTypeRule {
  readonly id: string;
  /** The title on the strip and in the launcher, already in the interface's language. */
  readonly title: string;
  /**
   * A short glyph shown on the tab and in the launcher: two letters in the house style, dense
   * information rather than a decorative icon set. Left out, it is made from the title; `null`
   * for none, where the tab's name already says what it is: the strip and the launcher then draw
   * no glyph.
   */
  readonly icon?: string | null;
  /** The launcher's grouping: the id of one of the desk's `categories`. */
  readonly category?: string;
  /**
   * Whether the launcher offers this type (it does unless `false`). A type kept off the launcher
   * still opens through `openTab`: a detail tab opened from a list, say.
   */
  readonly launchable?: boolean;
  /** The state a new tab of this type starts with when the caller gives none. */
  readonly initialState?: () => S;
  /** The surface, */
  readonly component?: ComponentType;
  /** or the way to load it when the first tab of the type opens (`() => import('./Reports.tsx')`). */
  readonly load?: () => Promise<{ readonly default: ComponentType }>;
  /**
   * The name of the one thing a tab shows (a file, a customer), when it shows one: the strip then
   * reads that name in place of the type's title, so three tabs of one type can be told apart.
   */
  nameOf?(tab: TabRecord<S>): string | null;
}

/** Declares one tab type with its state's shape checked: `defineTabType<NotesState>({ … })`. */
export function defineTabType<S = unknown>(definition: TabTypeDefinition<S>): TabTypeDefinition<S> {
  return definition;
}

/**
 * An entry a program lists in the launcher in place of the tab types (`LauncherOptions`): a thing
 * it can open, such as one of its projects.
 */
export interface LauncherEntry {
  /** What the program knows the entry by, the same from one opening of the launcher to the next. */
  readonly id: string;
  readonly label: string;
  /** A second line, drawn muted and cut with an ellipsis. */
  readonly detail?: string;
  /** A short mark before the label, as a tab type's glyph. */
  readonly glyph?: string;
  /** The heading the entry is listed under; the entries of one group sit together, in the order given. */
  readonly group?: string;
}

/**
 * A launcher that lists a program's own entries in place of the tab types: on every window's "+"
 * and in the inline launcher of an empty window. dotab opens nothing itself; the program does,
 * told which window's launcher was used.
 */
export interface LauncherOptions {
  /**
   * The entries to list.
   *
   * `entries()` is called while the desk renders: each time a "+" opens, and on every redraw while
   * a window is empty (once a redraw, whatever the number of empty windows). It must be pure and
   * cheap; a program that fetches its entries caches them on its own side.
   */
  readonly entries: () => readonly LauncherEntry[];
  /** An entry chosen in the launcher of `windowId` (the session's own window). */
  readonly onChoose: (entry: LauncherEntry, place: { readonly windowId: string }) => void;
  /** The words shown when there is no entry; the labels' `launcherEmpty` unless given. */
  readonly empty?: string;
}

/**
 * The rows of a program's list (`entries()`) that can be drawn: objects with a string `id` and a
 * string `label`, and a `detail`, `glyph` and `group` that are strings or absent. Anything else (a
 * `null`, a row without a label, a second line that is no string) is dropped and counted, so that
 * a bad row costs that row and not the launcher. An answer that is no array gives none. A list
 * with nothing to drop is handed back as it is.
 */
export function drawableLauncherEntries(listed: unknown): { readonly entries: readonly LauncherEntry[]; readonly dropped: number } {
  if (!Array.isArray(listed)) return { entries: [], dropped: 0 };
  const text = (value: unknown, optional: boolean) => typeof value === 'string' || (optional && value === undefined);
  const entries = (listed as unknown[]).filter((row): row is LauncherEntry => {
    if (typeof row !== 'object' || row === null) return false;
    const { id, label, detail, glyph, group } = row as Record<string, unknown>;
    return text(id, false) && text(label, false) && text(detail, true) && text(glyph, true) && text(group, true);
  });
  return entries.length === listed.length ? { entries: listed as LauncherEntry[], dropped: 0 } : { entries, dropped: listed.length - entries.length };
}

/** One heading of a launcher of entries and the entries under it; `null` for those under none. */
export interface LauncherEntryGroup {
  readonly title: string | null;
  readonly entries: readonly LauncherEntry[];
}

/**
 * A launcher's entries under their headings: each group where its first entry stands, its
 * entries in the order given; the entries that name no group form a group with no heading, placed
 * the same way.
 */
export function launcherEntryGroups(entries: readonly LauncherEntry[]): readonly LauncherEntryGroup[] {
  const groups: { readonly title: string | null; readonly entries: LauncherEntry[] }[] = [];
  for (const entry of entries) {
    const title = entry.group === undefined || entry.group === '' ? null : entry.group;
    let group = groups.find((candidate) => candidate.title === title);
    if (group === undefined) {
      group = { title, entries: [] };
      groups.push(group);
    }
    group.entries.push(entry);
  }
  return groups;
}

/** A heading of the launcher's menu; types are grouped under the category whose id they name. */
export interface LauncherCategory {
  readonly id: string;
  readonly title: string;
}

/** One group of the launcher's menu: a heading (or none) and the types under it. */
export interface LauncherGroup {
  readonly id: string | null;
  readonly title: string | null;
  readonly entries: readonly TabTypeDefinition[];
}

/** The menu's groups: the uncategorised first, then the given categories in order, then any other. */
export function launcherGroups(
  types: readonly TabTypeDefinition[],
  categories: readonly LauncherCategory[] = [],
): readonly LauncherGroup[] {
  const groups: LauncherGroup[] = [];
  const plain = types.filter((type) => type.category === undefined);
  if (plain.length > 0) groups.push({ id: null, title: null, entries: plain });
  const listed = new Set<string>();
  for (const category of categories) {
    if (listed.has(category.id)) continue;
    listed.add(category.id);
    const entries = types.filter((type) => type.category === category.id);
    if (entries.length > 0) groups.push({ id: category.id, title: category.title, entries });
  }
  for (const type of types) {
    if (type.category === undefined || listed.has(type.category)) continue;
    listed.add(type.category);
    groups.push({ id: type.category, title: type.category, entries: types.filter((other) => other.category === type.category) });
  }
  return groups;
}

/**
 * The name of the one thing a tab shows, as its type says it, or `null`. A type's `nameOf` reads
 * a state that came from storage and is the program's own code: one that throws must cost the
 * tab its name, not the window its strip.
 */
export function tabNameOf(type: TabTypeDefinition | null | undefined, tab: TabRecord): string | null {
  if (!type?.nameOf) return null;
  try {
    const name = type.nameOf(tab);
    return typeof name === 'string' ? name : null;
  } catch {
    return null;
  }
}

/**
 * The glyph of a type: its own, else the initials of its title, else two question marks; the
 * empty string for a type that asks for none (`icon: null`), which is drawn without one.
 */
export function tabGlyph(type: Pick<TabTypeDefinition, 'icon' | 'title'> | null | undefined): string {
  if (!type) return '??';
  if (type.icon === null) return '';
  if (type.icon !== undefined && type.icon !== '') return type.icon;
  const words = type.title.trim().split(/\s+/u).filter((word) => word.length > 0);
  const letters = words.length >= 2
    ? [...words[0]!][0]! + [...words[1]!][0]!
    : [...(words[0] ?? '')].slice(0, 2).join('');
  return letters === '' ? '??' : letters.toLocaleUpperCase();
}

/**
 * The ids of a tab's two elements, its tab on the strip and its body, under a desk's own prefix: a
 * tab names its body (`aria-controls`) and a body is named by its tab (`aria-labelledby`). A tab's
 * id may hold any character; what an element id should not is written as its code.
 */
export function tabElementIds(prefix: string, tabId: string): { readonly tab: string; readonly body: string } {
  // The underscore that opens a code is itself written as one, so no two ids meet ("a.b", "a_2e_b").
  const safe = tabId.replace(/[^A-Za-z0-9-]/g, (character) => `_${character.codePointAt(0)!.toString(16)}_`);
  return { tab: `${prefix}tab-${safe}`, body: `${prefix}body-${safe}` };
}

/**
 * The palette entry of a link group as one of the stylesheet's eight tints, whatever integer it
 * holds; as one of the first `size`, for a palette of the settings that has fewer.
 */
export function paletteSlot(paletteIndex: number, size = 8): number {
  const index = Number.isFinite(paletteIndex) ? Math.trunc(paletteIndex) : 0;
  return ((index % size) + size) % size;
}
