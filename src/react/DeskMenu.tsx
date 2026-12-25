import { useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';

import { NarrowHeadingsContext } from './context.tsx';
import { placeMenu, type MenuPlacement, type PlacementRect } from '../core/placement.ts';

/** One entry of a menu of the desk. */
export interface DeskMenuItem {
  readonly id: string;
  readonly label: string;
  /** Listed but not to be chosen: what does not apply here, such as splitting a window's only tab. */
  readonly disabled?: boolean;
  /** In a menu of choices (the tabs of a window), whether this is the one in force. */
  readonly checked?: boolean;
  /** A short mark before the label: a tab's glyph. */
  readonly glyph?: string;
  /** A link group's mark before the label, by its palette slot; `null` for the empty ring of no group. */
  readonly swatch?: number | null;
  /** Set apart from the entries before it by a rule. */
  readonly separated?: boolean;
  readonly onSelect: () => void;
}

/** What a menu of the desk takes: its name, where it opens from, its entries, and how it closes. */
export interface DeskMenuProps {
  /** The menu's name, for a screen reader. */
  readonly label: string;
  /** The button it opens from, or the point the pointer stood at, in the viewport's pixels. */
  readonly anchor: PlacementRect;
  readonly items: readonly DeskMenuItem[];
  /**
   * Asked to close: after a choice, on Escape or Tab, or on a press outside. `restoreFocus` is
   * true when the keyboard should be given back to where the menu was opened from.
   */
  readonly onClose: (restoreFocus: boolean) => void;
  /** What the menu lists, for a program's styles and tests: `data-menu` on its element. */
  readonly kind: string;
  /** The button it was opened from: a press on it is no press outside, so the button can close it. */
  readonly opener?: HTMLElement | null;
}

/**
 * A menu of the desk: a tab's, a window's, the list of a window's tabs, the link groups of a
 * collapsed desk. Drawn over the page at the
 * place `placeMenu` gives it, inside the viewport, and worked as a menu is: the focus on its first
 * entry (or on the one in force, or on the menu when no entry may be chosen), Up and Down to move,
 * Home and End to the ends, Enter or Space to choose, Escape to close and give the keyboard back,
 * Tab to close and go on from where the menu was opened. Presentation only:
 * an entry's `onSelect` is a callback the desk hands down.
 */
export function DeskMenu({ label, anchor, items, onClose, kind, opener = null }: DeskMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const roomy = useContext(NarrowHeadingsContext);
  const [placement, setPlacement] = useState<MenuPlacement | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  // Placed before the first paint, from the menu's own size, so it never shows outside the viewport.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (menu === null) return;
    const rect = menu.getBoundingClientRect();
    setPlacement(placeMenu(anchor, { width: rect.width, height: rect.height }, { width: window.innerWidth, height: window.innerHeight }));
  }, [anchor]);

  // The keyboard is in the menu once it stands where it belongs: on the entry in force or the
  // first, or on the menu itself when no entry may be chosen, so that Escape still closes it.
  useEffect(() => {
    if (placement === null) return;
    const entries = enabledEntries(menuRef.current);
    const chosen = entries.find((entry) => entry.getAttribute('aria-checked') === 'true') ?? entries[0];
    if (chosen !== undefined) chosen.focus();
    else menuRef.current?.focus();
    // Once, when it is placed: a later placement must not take the focus from where it went.
  }, [placement === null]);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || opener?.contains(target)) return;
      closeRef.current(false);
    }
    function onLeave() {
      closeRef.current(false);
    }
    // The menu is not where it opened any more: closed, with the keyboard it holds given back.
    function onResize() {
      closeRef.current(menuRef.current?.contains(document.activeElement) === true);
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', onResize);
    window.addEventListener('blur', onLeave);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('blur', onLeave);
    };
  }, [opener]);

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const entries = enabledEntries(menuRef.current);
    const at = entries.indexOf(document.activeElement as HTMLElement);
    const go = (index: number) => {
      event.preventDefault();
      entries[(index + entries.length) % entries.length]?.focus();
    };
    if (event.key === 'ArrowDown') go(at + 1);
    else if (event.key === 'ArrowUp') go(at < 0 ? -1 : at - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(-1);
    else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose(true);
    } else if (event.key === 'Tab') {
      // The keyboard goes back to where the menu was opened from, and Tab goes on from there: the
      // menu, the last thing of the page, would otherwise send it out of the page.
      onClose(true);
    }
  }

  const style = placement === null
    ? { left: 0, top: 0, visibility: 'hidden' as const }
    : { left: placement.left, top: placement.top, maxHeight: placement.maxHeight };

  return createPortal(
    <div
      ref={menuRef}
      className={`dotab-menu${roomy ? ' dotab-menu--roomy' : ''}`}
      role="menu"
      aria-label={label}
      data-menu={kind}
      style={style}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      // The Menu key may send its own press of the other button once the menu is open (Windows,
      // on the key's release): over the menu it opens nothing more.
      onContextMenu={(event) => event.preventDefault()}
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
          aria-checked={item.checked}
          className={`dotab-menu__item${item.separated ? ' dotab-menu__item--separated' : ''}`}
          data-menu-item={item.id}
          tabIndex={-1}
          disabled={item.disabled}
          onClick={() => {
            onClose(true);
            item.onSelect();
          }}
        >
          {item.glyph !== undefined && item.glyph !== '' && <span className="dotab-menu__glyph" aria-hidden="true">{item.glyph}</span>}
          {item.swatch !== undefined && (
            <span className={`dotab-link-badge dotab-link-badge--${item.swatch ?? 'none'}`} aria-hidden="true" />
          )}
          <span className="dotab-menu__label">{item.label}</span>
        </button>
      ))}
    </div>,
    document.body,
  );
}

/** The entries of a menu that may be chosen, in order. */
function enabledEntries(menu: HTMLElement | null): HTMLElement[] {
  if (menu === null) return [];
  return [...menu.querySelectorAll<HTMLElement>('.dotab-menu__item')].filter((entry) => !(entry as HTMLButtonElement).disabled);
}
