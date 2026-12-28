import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';

import { placeMenu } from '../core/placement.ts';
import { DEFAULT_EXTRA_LABELS, DEFAULT_LABELS, type DotabExtraLabels, type DotabLabels } from '../locales/labels.ts';
import { launcherEntryGroups, launcherGroups, launcherShortcuts, shortcutPlace, tabGlyph, typedLauncherEntry, type LauncherCategory, type LauncherEntry, type LauncherShortcuts, type TabTypeDefinition } from './types.ts';

/** Launchers made in this page: what keeps the ids of each its own, also over two desks (two React roots). */
let launchersMade = 0;

/** Letters typed no further apart than this (ms) are read together. */
const TYPED_TOGETHER = 700;

/**
 * The React keys of a list of entries: each its id, so that an entry keeps its element, and the
 * keyboard its place on it, when one above it goes or comes; a count is added to a repeated id alone.
 */
function entryKeys(entries: readonly LauncherEntry[]): readonly string[] {
  const seen = new Map<string, number>();
  return entries.map(({ id }) => {
    const before = seen.get(id) ?? 0;
    seen.set(id, before + 1);
    return before === 0 ? `i:${id}` : `r${before}:${id}`;
  });
}

/** What the launcher takes: the types on offer, their headings, and what to do with a choice. */
export interface TabLauncherProps {
  /** The types on offer, in the registry's order; the desk has already left out what it does not offer. */
  readonly types: readonly TabTypeDefinition[];
  /**
   * The menu's headings in order. A type is listed under the category it names; a category no
   * heading is given for comes after the others under its own id, and types naming none come
   * first, under no heading.
   */
  readonly categories?: readonly LauncherCategory[];
  /** Opens a tab of this type in the window whose launcher was clicked: the caller closes over the window. */
  readonly onOpen: (typeId: string) => void;
  /** Inline mode: the empty-window state renders the same menu open, with no "+" toggle. */
  readonly inline?: boolean;
  /** The desk's words; the ones added since the first set may be left out (English). */
  readonly labels?: DotabLabels & Partial<DotabExtraLabels>;
  /**
   * A program's own entries, listed in place of the types: read when the menu opens (in the
   * inline form, whenever it is drawn). With them, `types` and `categories` are not listed.
   */
  readonly entries?: () => readonly LauncherEntry[];
  /** An entry chosen: the caller closes over the window. */
  readonly onChooseEntry?: (entry: LauncherEntry) => void;
  /** The words shown when `entries` gives none; the labels' `launcherEmpty` unless given. */
  readonly empty?: string;
  /** The keys that choose an entry: 1 to 9 for the first nine unless given; see `LauncherShortcuts`. */
  readonly shortcuts?: LauncherShortcuts;
}

/**
 * The launcher: a "+" on every window's tab strip opening a categorised menu of tab types, and,
 * in its inline form, the empty-window state, so the one case with no strip to click still
 * offers the same menu. Placement is answered by the click site: the new tab opens in the window
 * whose "+" was clicked. The only local state is whether the menu is open, which is
 * presentation, not session state.
 *
 * The dropdown renders through a portal to `document.body` with `position: fixed`, anchored from
 * the toggle's `getBoundingClientRect()`: below it and from its left edge when there is room, and
 * towards the side that has room otherwise (`placeMenu`), so it never runs off the viewport. In the
 * tree it would sit inside the window's heading, whose panes are `overflow: hidden`, so no z-index
 * could surface it. The inline empty-window form has no scroll container to escape and stays in
 * the tree.
 *
 * Worked from the keyboard as a menu button is: opened by Enter or Space, the focus goes to its
 * first entry; Up and Down move, Home and End go to the ends, Escape closes and gives the focus
 * back to the "+".
 *
 * Each heading's entries are a `group` named by the heading (`aria-labelledby`), and the lists
 * between the menu and its entries say nothing of their own (`role="none"`), so a screen reader
 * hears the groups of the menu; entries under no heading are the menu's own.
 *
 * Handed `entries`, it lists a program's own entries in place of the types, in the same menu and
 * worked the same way: under their group headings, each with its glyph and a muted second line,
 * and the `empty` words (a disabled entry) when there is none to list. An entry's `children` stand
 * under it, set in, as a `group` named by its label; the arrows, Home and End walk both levels in the
 * order seen.
 *
 * A typed letter goes to the next entry that begins with it, in either level, and letters typed
 * together to the one that begins with them; a Hangul consonant stands for the syllables it begins.
 * Keys of an input method's composition are left to it.
 *
 * An entry's key (`launcherShortcuts`) is drawn at its end, and pressed bare, once, while the list has
 * the keyboard it chooses the entry as a press on it does, before any typed letter is looked for;
 * but right after letters that led to an entry it is one more letter of the name. An
 * open dropdown has the keyboard also while it is still on the "+", as after a press of the mouse.
 */
export function TabLauncher(props: TabLauncherProps) {
  const labels = { ...DEFAULT_LABELS, ...DEFAULT_EXTRA_LABELS, ...props.labels };
  const [open, setOpen] = useState(false);
  // The program's entries as read when the menu opened, so the list holds still while it is open.
  const [listed, setListed] = useState<readonly LauncherEntry[]>([]);
  // A group of the menu is named by its heading for assistive technology: ids of the launcher's own.
  const [ownId] = useState(() => {
    launchersMade += 1;
    return `dotab-launcher-${launchersMade}`;
  });
  // The letters typed last in the menu, when, and whether they led to an entry.
  const typed = useRef<{ letters: string; at: number; found: boolean }>({ letters: '', at: 0, found: false });
  const headingId = (index: number) => `${ownId}-heading-${index}`;
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number; maxHeight?: number }>({ top: 0, left: 0 });
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  // Whether the menu was opened from the keyboard, which then goes into it.
  const byKeyboard = useRef(false);
  const groups = launcherGroups(props.types, props.categories);
  const menuOpen = props.inline || open;
  const entries = props.entries === undefined ? null : props.inline ? props.entries() : listed;
  const entryGroups = launcherEntryGroups(entries ?? []);
  // Each entry's key, by its place in the order drawn: the order of the entries' elements in the menu.
  const drawn: readonly LauncherEntry[] = !menuOpen ? [] : entries !== null
    ? entryGroups.flatMap((group) => group.entries.flatMap((entry) => [entry, ...(entry.children ?? [])]))
    : groups.flatMap((group) => group.entries.map(({ id, title, category, shortcut }) => ({ id, label: title, group: category, shortcut })));
  const keys = launcherShortcuts(drawn, props.shortcuts);
  // By place, not by entry: a program may list one entry twice. The buttons are drawn in this order.
  let drawnSoFar = 0;
  const nextKey = () => keys[drawnSoFar++] ?? null;

  /** Chooses the entry whose key this is, if any, as a press on it does; whether the press is done with. */
  function takeKey(event: KeyboardEvent): boolean {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.altKey || event.metaKey) return false;
    const place = shortcutPlace(keys, event.key);
    if (place < 0) return false;
    event.preventDefault();
    if (!event.repeat) menuRef.current?.querySelectorAll<HTMLElement>('.dotab-launcher__entry')[place]?.click();
    return true;
  }
  const latestTakeKey = useRef(takeKey);
  latestTakeKey.current = takeKey;

  const reposition = useCallback(() => {
    const toggle = toggleRef.current;
    if (!toggle) return;
    const menu = menuRef.current;
    // The menu's whole height, not the height a placement before may have cut it to.
    const size = menu ? { width: menu.offsetWidth, height: menu.scrollHeight } : { width: 0, height: 0 };
    const placed = placeMenu(toggle.getBoundingClientRect(), size, { width: window.innerWidth, height: window.innerHeight });
    setMenuPosition((previous) => (previous.top === placed.top && previous.left === placed.left && previous.maxHeight === placed.maxHeight ? previous : placed));
  }, []);

  // Position the menu BEFORE the browser paints its first frame. Done in a plain effect, the menu
  // paints once at its initial {0,0}, the top-left of the viewport and nowhere near the "+", and
  // only then jumps under the toggle; a click aimed at where the options should be lands on
  // nothing the first time the menu opens. A layout effect runs after the DOM mutation and before
  // paint, so the first visible frame is already anchored and the first click hits.
  useLayoutEffect(() => {
    if (props.inline || !open) return;
    reposition();
    if (byKeyboard.current) menuRef.current?.querySelector<HTMLElement>('.dotab-launcher__entry, .dotab-launcher__empty')?.focus();
  }, [props.inline, open, reposition]);

  useEffect(() => {
    if (props.inline || !open) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || toggleRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      // The keyboard on the "+", or nowhere (what has it holds the "+" too, the page itself, say).
      const toggle = toggleRef.current;
      if (toggle !== null && document.activeElement?.contains(toggle) && latestTakeKey.current(event)) {
        event.stopPropagation();
        return;
      }
      // An Escape that ends a composition belongs to the input method.
      if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
      if (menuRef.current?.contains(document.activeElement)) toggleRef.current?.focus();
      setOpen(false);
    }
    // Capture-phase scroll: the tab strip's own scroll does not bubble, and any ancestor
    // scrolling moves the anchor, so the fixed menu must follow (or a resize reflow it).
    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('scroll', reposition, true);
      window.removeEventListener('resize', reposition);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [props.inline, open, reposition]);

  // A choice gives the keyboard back to the "+" before the menu goes, as Tab does: the entry that
  // held it goes with the menu, and the keyboard would fall to the page. What a choice opens may
  // take it on from there.
  function choose(typeId: string) {
    if (!props.inline) toggleRef.current?.focus();
    setOpen(false);
    props.onOpen(typeId);
  }

  function chooseEntry(entry: LauncherEntry) {
    if (!props.inline) toggleRef.current?.focus();
    setOpen(false);
    props.onChooseEntry?.(entry);
  }

  function onMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    // Right after letters that led to an entry a key goes on with its name ("A", then "3"), and is
    // no entry's key: the "3" of a name must not open the third entry.
    const typing = typed.current.found && event.timeStamp - typed.current.at <= TYPED_TOGETHER && [...event.key].length === 1;
    if (!typing && takeKey(event.nativeEvent)) {
      // The key has done its work: it is no shortcut of the program's page as well.
      event.stopPropagation();
      return;
    }
    const entries = [...event.currentTarget.querySelectorAll<HTMLElement>('.dotab-launcher__entry')];
    const at = entries.indexOf(document.activeElement as HTMLElement);
    const go = (index: number) => {
      event.preventDefault();
      entries[(index + entries.length) % entries.length]?.focus();
    };
    if (event.key === 'ArrowDown') go(at + 1);
    else if (event.key === 'ArrowUp') go(at < 0 ? -1 : at - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(-1);
    else if (event.key === 'Tab' && !props.inline) {
      // Back to the "+", and Tab goes on from there rather than out of the page.
      toggleRef.current?.focus();
      setOpen(false);
    } else if ([...event.key].length === 1 && event.key.trim() !== '' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = event.timeStamp;
      const before = now - typed.current.at <= TYPED_TOGETHER ? typed.current.letters : '';
      // A vowel of a Hangul keyboard only completes the syllable its consonant began.
      const letters = /[\u314f-\u3163]/.test(event.key) ? before : before + event.key;
      const labels = entries.map((entry) => entry.querySelector('.dotab-launcher__label')?.textContent ?? '');
      const place = typedLauncherEntry(labels, at, letters);
      // The wait ends so long after the last letter that matched: one that does not begins none anew.
      typed.current = { letters, at: typing && place < 0 ? typed.current.at : now, found: place >= 0 || typing };
      if (letters !== before && place >= 0) {
        go(place);
        // The letter has done its work: it is no shortcut of the program's page as well.
        event.stopPropagation();
      }
    }
  }

  function hint(key: string | null) {
    return key === null ? null
      : <kbd className="dotab-launcher__key" aria-hidden="true">{[...key].length === 1 ? key.toLocaleUpperCase() : key}</kbd>;
  }

  function entryButton(entry: LauncherEntry, labelId?: string) {
    const key = nextKey();
    return (
      <button
        type="button"
        role="menuitem"
        className="dotab-launcher__entry"
        data-entry-id={entry.id}
        aria-keyshortcuts={key ?? undefined}
        onClick={() => chooseEntry(entry)}
      >
        {entry.glyph !== undefined && entry.glyph !== '' && <span className="dotab-launcher__glyph" aria-hidden="true">{entry.glyph}</span>}
        <span className="dotab-launcher__text">
          <span id={labelId} className="dotab-launcher__label">{entry.label}</span>
          {entry.detail !== undefined && entry.detail !== '' && <span className="dotab-launcher__detail">{entry.detail}</span>}
        </span>
        {hint(key)}
      </button>
    );
  }

  const nested = entries?.some((entry) => (entry.children?.length ?? 0) > 0) ?? false;
  const menu = menuOpen && entries !== null ? (
    <div
      ref={menuRef}
      className={`dotab-launcher__menu dotab-launcher__menu--entries${nested ? ' dotab-launcher__menu--nested' : ''}`}
      role="menu"
      aria-label={labels.newTab}
      style={props.inline ? undefined : menuPosition}
      onKeyDown={onMenuKeyDown}
    >
      {entries.length === 0 ? (
        <div className="dotab-launcher__empty" role="menuitem" aria-disabled="true" tabIndex={-1}>
          {props.empty ?? labels.launcherEmpty}
        </div>
      ) : (
        entryGroups.map((group, index) => (
          <section
            key={group.title === null ? `\u0000${index}` : `g:${group.title}`}
            className="dotab-launcher__category"
            role={group.title === null ? 'none' : 'group'}
            aria-labelledby={group.title === null ? undefined : headingId(index)}
          >
            {group.title !== null && <h3 id={headingId(index)} className="dotab-launcher__category-title">{group.title}</h3>}
            <ul className="dotab-launcher__list" role="none">
              {group.entries.map((entry, at, siblings) => {
                const children = entry.children ?? [];
                const labelId = children.length > 0 ? `${ownId}-entry-${index}-${at}` : undefined;
                return (
                  <li key={entryKeys(siblings)[at]} role="none">
                    {entryButton(entry, labelId)}
                    {children.length > 0 && (
                      <ul className="dotab-launcher__children" role="group" aria-labelledby={labelId}>
                        {children.map((child, place, siblings) => (
                          <li key={entryKeys(siblings)[place]} role="none">{entryButton(child)}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  ) : menuOpen ? (
    <div
      ref={menuRef}
      className="dotab-launcher__menu"
      role="menu"
      aria-label={labels.newTab}
      style={props.inline ? undefined : menuPosition}
      onKeyDown={onMenuKeyDown}
    >
      {groups.map((group, index) => (
        <section
          key={group.id ?? ''}
          className="dotab-launcher__category"
          data-category={group.id ?? undefined}
          role={group.title === null ? 'none' : 'group'}
          aria-labelledby={group.title === null ? undefined : headingId(index)}
        >
          {group.title !== null && <h3 id={headingId(index)} className="dotab-launcher__category-title">{group.title}</h3>}
          <ul className="dotab-launcher__list" role="none">
            {group.entries.map((tabType) => {
              const key = nextKey();
              return (
                <li key={tabType.id} role="none">
                  <button
                    type="button"
                    role="menuitem"
                    className="dotab-launcher__entry"
                    data-tab-type={tabType.id}
                    aria-keyshortcuts={key ?? undefined}
                    onClick={() => choose(tabType.id)}
                  >
                    {tabGlyph(tabType) !== '' && <span className="dotab-launcher__glyph" aria-hidden="true">{tabGlyph(tabType)}</span>}
                    <span className="dotab-launcher__label">{tabType.title}</span>
                    {hint(key)}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  ) : null;

  return (
    <div className={`dotab-launcher${props.inline ? ' dotab-launcher--inline' : ''}`}>
      {!props.inline && (
        <button
          ref={toggleRef}
          type="button"
          className="dotab-launcher__toggle"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={labels.newTab}
          title={labels.newTab}
          onClick={(event) => {
            // A press of Enter or Space clicks with no pointer behind it: detail 0.
            byKeyboard.current = event.detail === 0;
            // A program's entries are read as the menu opens.
            if (!open && props.entries !== undefined) setListed(props.entries());
            setOpen((previous) => !previous);
          }}
        >
          +
        </button>
      )}
      {props.inline ? menu : menu && createPortal(menu, document.body)}
    </div>
  );
}
