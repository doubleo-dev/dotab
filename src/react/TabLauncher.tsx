import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';

import { placeMenu } from '../core/placement.ts';
import { DEFAULT_LABELS, type DotabLabels } from '../locales/labels.ts';
import { launcherGroups, tabGlyph, type LauncherCategory, type TabTypeDefinition } from './types.ts';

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
  readonly labels?: DotabLabels;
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
 */
export function TabLauncher(props: TabLauncherProps) {
  const labels = props.labels ?? DEFAULT_LABELS;
  const [open, setOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number; maxHeight?: number }>({ top: 0, left: 0 });
  const toggleRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  // Whether the menu was opened from the keyboard, which then goes into it.
  const byKeyboard = useRef(false);
  const groups = launcherGroups(props.types, props.categories);
  const menuOpen = props.inline || open;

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
    if (byKeyboard.current) menuRef.current?.querySelector<HTMLElement>('.dotab-launcher__entry')?.focus();
  }, [props.inline, open, reposition]);

  useEffect(() => {
    if (props.inline || !open) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || toggleRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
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

  function choose(typeId: string) {
    setOpen(false);
    props.onOpen(typeId);
  }

  function onMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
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
    }
  }

  const menu = menuOpen ? (
    <div
      ref={menuRef}
      className="dotab-launcher__menu"
      role="menu"
      aria-label={labels.newTab}
      style={props.inline ? undefined : menuPosition}
      onKeyDown={onMenuKeyDown}
    >
      {groups.map((group) => (
        <section key={group.id ?? ''} className="dotab-launcher__category" data-category={group.id ?? undefined}>
          {group.title !== null && <h3 className="dotab-launcher__category-title">{group.title}</h3>}
          <ul className="dotab-launcher__list">
            {group.entries.map((tabType) => (
              <li key={tabType.id}>
                <button
                  type="button"
                  role="menuitem"
                  className="dotab-launcher__entry"
                  data-tab-type={tabType.id}
                  onClick={() => choose(tabType.id)}
                >
                  {tabGlyph(tabType) !== '' && <span className="dotab-launcher__glyph" aria-hidden="true">{tabGlyph(tabType)}</span>}
                  <span className="dotab-launcher__label">{tabType.title}</span>
                </button>
              </li>
            ))}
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
