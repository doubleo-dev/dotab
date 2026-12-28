import type { ComponentType } from 'react';

import type { TabRecord, TabTypeRule } from '../core/session.ts';

export { paletteSlot } from '../core/palette.ts';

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
  /** The key that chooses this type in a launcher of types; `null` for none. See `launcherShortcuts`. */
  readonly shortcut?: string | null;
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
  /**
   * The entry's own items, such as the projects of a list of projects: drawn under it, set in, as a
   * group named by it, and chosen as it is. One level: the `children` and the `group` of a child are
   * not read.
   */
  readonly children?: readonly LauncherEntry[];
  /**
   * The key that chooses the entry while the list has the keyboard, as `KeyboardEvent.key` gives it
   * ('3', 'n', 'F2'), a letter in either case; `null` for none. Left out, the desk's
   * `launcherShortcuts` says. A child has its own.
   */
  readonly shortcut?: string | null;
}

/**
 * Which key an entry of the launcher has that names none itself: `false` for none, or a function of
 * the entry and its place in the list as it is drawn (from 0, an entry's children right after it),
 * answering the key, or nothing for none. In a launcher of types it is handed the type's id, title
 * and category as `id`, `label` and `group`. Called as the list is drawn, so pure and cheap.
 */
export type LauncherShortcuts = false | ((entry: LauncherEntry, place: number) => string | null | undefined);

/** The keys a launcher has uses of its own for, and those that are no press of their own. */
const KEPT_KEYS = new Set([
  ' ', 'Enter', 'Escape', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End',
  'Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Dead', 'Process', 'Unidentified',
]);

/** A key as two are compared: a single character without case, a named key as it is. */
function comparedKey(key: string): string {
  return [...key].length === 1 ? key.toLocaleLowerCase() : key;
}

/** The first nine entries get 1 to 9, the rest none: what a launcher does when the program says nothing. */
function firstNine(_entry: LauncherEntry, place: number): string | null {
  return place < 9 ? String(place + 1) : null;
}

/**
 * The key of each entry of a launcher, in the order drawn, `null` for none. The keys the entries name
 * themselves (`shortcut`) are given out first, then those `shortcuts` answers for the others (1 to 9
 * unless given). A key already given out is not given again: the first entry in the order drawn has
 * it, the other none. A key the launcher uses itself (the arrows, Enter, Escape, …) is none.
 */
export function launcherShortcuts(entries: readonly LauncherEntry[], shortcuts: LauncherShortcuts = firstNine): readonly (string | null)[] {
  const taken = new Set<string>();
  const give = (key: unknown): string | null => {
    if (typeof key !== 'string' || key === '' || KEPT_KEYS.has(key) || taken.has(comparedKey(key))) return null;
    taken.add(comparedKey(key));
    return key;
  };
  const own = entries.map((entry) => give(entry.shortcut));
  return entries.map((entry, place) => (entry.shortcut === undefined && shortcuts !== false ? give(shortcuts(entry, place)) : own[place]!));
}

/** The place of the entry a pressed key chooses, among the keys `launcherShortcuts` gave; -1 for none. */
export function shortcutPlace(keys: readonly (string | null)[], pressed: string): number {
  return keys.findIndex((key) => key !== null && comparedKey(key) === comparedKey(pressed));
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
  let dropped = 0;
  let changed = false;
  const entries: LauncherEntry[] = [];
  for (const row of listed as unknown[]) {
    if (!isLauncherEntry(row)) {
      dropped += 1;
      continue;
    }
    const given: unknown = row.children;
    if (given === undefined) {
      entries.push(row);
      continue;
    }
    // A bad child costs that child; `children` that is no array counts as one, and its entry stands.
    const children = Array.isArray(given) ? (given as unknown[]).filter(isLauncherEntry) : [];
    const bad = Array.isArray(given) ? given.length - children.length : 1;
    if (bad === 0) entries.push(row);
    else {
      entries.push({ ...row, children });
      changed = true;
      dropped += bad;
    }
  }
  return dropped === 0 && !changed ? { entries: listed as LauncherEntry[], dropped: 0 } : { entries, dropped };
}

function isLauncherEntry(row: unknown): row is LauncherEntry {
  if (typeof row !== 'object' || row === null) return false;
  const { id, label, detail, glyph, group } = row as Record<string, unknown>;
  const text = (value: unknown) => typeof value === 'string';
  const optional = (value: unknown) => value === undefined || text(value);
  return text(id) && text(label) && optional(detail) && optional(glyph) && optional(group);
}

/** The initial consonants of the Hangul syllables, in their order, as a keyboard types them. */
const HANGUL_INITIALS = '\u3131\u3132\u3134\u3137\u3138\u3139\u3141\u3142\u3143\u3145\u3146\u3147\u3148\u3149\u314a\u314b\u314c\u314d\u314e';

/** Whether `typed` stands for `letter`: the same letter in any case, or the consonant a Hangul syllable begins with. */
function standsFor(typed: string, letter: string | undefined): boolean {
  if (letter === undefined) return false;
  if (typed.toLocaleLowerCase() === letter.toLocaleLowerCase()) return true;
  const syllable = letter.charCodeAt(0) - 0xac00;
  return syllable >= 0 && syllable < 11172 && HANGUL_INITIALS[Math.floor(syllable / 588)] === typed;
}

/**
 * Where the letters typed in a launcher lead: the place in `labels` (in the order seen) of the next
 * one that begins with them after `at`, the place that has the focus (-1 for none), round the end;
 * -1 for no match. One letter, or the same one again and again, goes on to the next match; more
 * letters keep the place they already match.
 */
export function typedLauncherEntry(labels: readonly string[], at: number, typed: string): number {
  const letters = [...typed];
  const [first] = letters;
  if (first === undefined) return -1;
  const again = letters.every((letter) => letter === first);
  const sought = again ? [first] : letters;
  const from = again ? at + 1 : Math.max(at, 0);
  for (let step = 0; step < labels.length; step += 1) {
    const place = (from + step) % labels.length;
    const label = [...(labels[place] ?? '').trimStart()];
    if (sought.every((letter, index) => standsFor(letter, label[index]))) return place;
  }
  return -1;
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
