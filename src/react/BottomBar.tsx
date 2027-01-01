import {
  createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState,
  type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode,
} from 'react';
import { createPortal, flushSync } from 'react-dom';

import { formatLabel, type DotabAllLabels } from '../locales/labels.ts';
import { groupsPutAway } from './bottomBarFit.ts';
import { useDotabLabels } from './context.tsx';
import { useCommitEffect } from './useOutside.ts';

/**
 * How a figure of the bottom bar stands, in the words of the badges: good, to be watched, bad, and one
 * that is known but no longer counts (an old one, say). Drawn as a mark of its own shape and read out
 * as a word, never as a colour alone.
 */
export type BottomBarState = 'ok' | 'warn' | 'danger' | 'muted';

/** Each state's mark, told apart by its shape, and the word a screen reader is given. */
const STATES: Readonly<Record<BottomBarState, { readonly mark: string; readonly word: keyof DotabAllLabels & `state${string}` }>> = {
  ok: { mark: '\u25CF', word: 'stateOk' },
  warn: { mark: '\u25B2', word: 'stateWarn' },
  danger: { mark: '\u25C6', word: 'stateDanger' },
  muted: { mark: '\u25CB', word: 'stateMuted' },
};

/** What is drawn for a figure the program does not have. */
const NOTHING = '\u2013';

/** What the bar tells its groups, and they it. */
interface BarContext {
  /** The ids of the groups that do not fit. */
  readonly away: readonly string[];
  /** The open list, for the groups put away to be drawn in; `null` while it is closed. */
  readonly list: HTMLElement | null;
  /** Has the bar measure again whenever this element's size changes, until the answer is called. */
  readonly watch: (element: HTMLElement) => () => void;
  /** A priority or a state changed, or what an item is, which no size tells. */
  readonly changed: () => void;
}
const BottomBarContext = createContext<BarContext | null>(null);

/** What the bottom bar takes: its name and its groups. */
export interface BottomBarProps {
  /** The bar's name for a screen reader, which lists it among the page's landmarks; "Status bar" in the interface's language unless given. */
  readonly label?: string;
  /** `BottomBarGroup`s, in the order drawn, each alone or inside a component of the program's own that adds no element around it. */
  readonly children?: ReactNode;
  readonly className?: string;
}

interface Fit {
  readonly away: readonly string[];
  /** The worst that a group put away has to say. */
  readonly state: 'warn' | 'danger' | null;
}
const ALL_FIT: Fit = { away: [], state: null };

/**
 * The thin bar under the desk, for figures a program keeps in view: rates, loads, voltages. Hand it to
 * `AppFrame` as `bottomBar`. It is one line of 24 pixels under a rule (`--dotab-bottombar-height`) and never
 * wraps or grows: groups that do not fit go, those of least `priority` first, behind one button at its
 * right end, which opens them as a list above the bar and carries the mark of the worst state among them.
 * Its figures are not announced as they change; each is read whole when a person comes to it.
 */
export function BottomBar({ label, children, className }: BottomBarProps) {
  const labels = useDotabLabels();
  const barRef = useRef<HTMLElement | null>(null);
  const groupsRef = useRef<HTMLDivElement | null>(null);
  const moreRef = useRef<HTMLButtonElement | null>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const [fit, setFit] = useState<Fit>(ALL_FIT);
  /** Where the open list stands: its foot and its right edge, from those of the viewport. */
  const [place, setPlace] = useState<{ readonly bottom: number; readonly right: number; readonly maxHeight: number; readonly maxWidth: string } | null>(null);
  const [list, setList] = useState<HTMLElement | null>(null);
  const listId = useId();

  const measure = useCallback(() => {
    // All by one measure: under the property `zoom` a box's own width and its rectangle's are not in the same pixels.
    const room = barRef.current?.getBoundingClientRect().width ?? 0;
    // A bar that is not drawn (on paper, in a part of the page that is hidden) has no width to fit to.
    if (room === 0 || groupsRef.current === null || moreRef.current === null) return;
    const groups = [...groupsRef.current.querySelectorAll<HTMLElement>(':scope > [data-group]')];
    const away = groupsPutAway(
      groups.map((group) => ({ id: group.dataset.group!, width: group.getBoundingClientRect().width, priority: Number(group.dataset.priority) })),
      room,
      moreRef.current.getBoundingClientRect().width,
    );
    const says = (state: string) => groups.some((group) => away.includes(group.dataset.group!) && group.querySelector(`[data-state="${state}"]`) !== null);
    const state = says('danger') ? 'danger' : says('warn') ? 'warn' : null;
    setFit((now) => (now.state === state && now.away.join() === away.join() ? now : { away, state }));
  }, []);

  /** The part of the bar that has the keyboard, kept also when that part goes with the keyboard on it. */
  const held = useRef<HTMLElement | null>(null);
  // The keyboard on something that goes (an item put away or back on the bar, a group the program takes away)
  // would fall to the page's body, where Escape reaches nothing: the list takes it, else the button, else the bar.
  // None of them does anything by Enter but the button, so a key meant for what went presses no other item.
  const keepFocus = useCallback(() => {
    const bar = barRef.current;
    const at = held.current;
    if (bar === null || at === null || !isGone(at)) return;
    held.current = null;
    const active = document.activeElement;
    if (active !== null && active !== document.body && active !== at) return;
    const list = bar.querySelector<HTMLElement>('.dotab-bottombar__list');
    const next = list ?? (moreRef.current !== null && !isGone(moreRef.current) ? moreRef.current : bar);
    if (next === bar) bar.tabIndex = -1;
    next.focus();
  }, []);

  // Many items change their state at once: the bar is measured once for them all, before it is painted.
  const due = useRef(false);
  const changed = useCallback(() => {
    if (due.current) return;
    due.current = true;
    queueMicrotask(() => {
      due.current = false;
      flushSync(measure);
      keepFocus();
    });
  }, [measure, keepFocus]);

  const watch = useCallback((element: HTMLElement) => {
    if (typeof ResizeObserver === 'undefined') return () => {};
    // Told before the browser paints, and drawn at once: a bar that narrows never shows the step between.
    const watching = (observer.current ??= new ResizeObserver(() => {
      flushSync(measure);
      // An item that went from a group that stays is told by the group's size alone.
      keepFocus();
    }));
    watching.observe(element);
    return () => {
      watching.unobserve(element);
      // The room it leaves is there once it is gone.
      queueMicrotask(() => {
        measure();
        keepFocus();
      });
    };
  }, [measure, keepFocus]);

  useCommitEffect(() => {
    measure();
    return watch(barRef.current!);
  }, [measure, watch]);

  // The order of the groups, told by no size. Read from the page without having it laid out, since a bar whose
  // figures change draws itself each second.
  const order = useRef('');
  useCommitEffect(() => {
    const now = [...groupsRef.current!.children].map((group) => (group as HTMLElement).dataset.group).join();
    if (now !== order.current) {
      order.current = now;
      measure();
    }
    // A group put away while the list is open is drawn at its end: it goes to its place, and the others stay where they are.
    // One that the program has just taken away is still named in `fit`, and counts for nothing.
    if (list === null) return;
    const listed = fit.away.map((id) => list.querySelector(`:scope > [data-listed="${id}"]`)).filter((group) => group !== null);
    if (listed.every((group, at) => list.children[at] === group)) return;
    // An element that is moved loses the keyboard: the others go before and after the one that has it.
    const still = listed.findIndex((group) => group.contains(document.activeElement));
    for (const [at, group] of listed.entries()) {
      if (at < still) list.insertBefore(group, listed[still]!);
      else if (at > still) list.append(group);
    }
  });

  const open = place !== null && fit.away.length > 0;
  // A list that went because every group fits is closed: it does not come back by itself with the next that does not.
  useEffect(() => {
    if (fit.away.length === 0) setPlace(null);
  }, [fit.away.length]);

  useEffect(keepFocus, [keepFocus, fit.away, open]);

  // The keyboard goes into the list once the groups are drawn in it: to the first thing to press, or
  // to the list itself, so that Escape closes it.
  useEffect(() => {
    if (list !== null) (pressable(list)[0] ?? list).focus();
  }, [list]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (list?.contains(target) || moreRef.current?.contains(target)) return;
      setPlace(null);
    }
    // Another window in front, or the list not where it opened any more: closed, with the keyboard it holds given back.
    function onLeave() {
      if (list?.contains(document.activeElement)) moreRef.current?.focus();
      setPlace(null);
    }
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', onLeave);
    window.addEventListener('blur', onLeave);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', onLeave);
      window.removeEventListener('blur', onLeave);
    };
  }, [open, list]);

  function close() {
    setPlace(null);
    moreRef.current?.focus();
  }

  function onListKey(event: ReactKeyboardEvent<HTMLElement>) {
    // The groups in the list are drawn from the bar, so their keys come by here, and the bar's own do too.
    if (list === null || !list.contains(event.target as Node)) return;
    const entries = pressable(list);
    const at = entries.indexOf(document.activeElement as HTMLElement);
    const go = (index: number) => entries[(index + entries.length) % entries.length]?.focus();
    // With nothing to go on to, the key is the browser's, which scrolls the list.
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) && (entries.length === 0 || (entries.length === 1 && at === 0))) return;
    if (event.key === 'ArrowDown') go(at + 1);
    else if (event.key === 'ArrowUp') go(at < 0 ? -1 : at - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(-1);
    else if (event.key === 'Escape') close();
    else if (event.key === 'Tab') {
      // On from the button, as from any menu.
      close();
      return;
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }

  /**
   * A press in the list gives the keyboard back before it does what it does, as in any menu, so that a dialog it
   * opens gives it back to the button in turn; the list closes after it, since an item taken away hears no press.
   */
  function onListPress(event: ReactMouseEvent<HTMLElement>) {
    if (list === null || !pressable(list).some((entry) => entry.contains(event.target as Node))) return;
    if (event.eventPhase === Event.CAPTURING_PHASE) moreRef.current?.focus();
    else setPlace(null);
  }

  /** Left for another place or for none, unless what had the keyboard is itself going, which some browsers tell as its being left. */
  function onBlur(event: ReactFocusEvent<HTMLElement>) {
    const left = event.target;
    queueMicrotask(() => {
      if (held.current === left && !isGone(left)) held.current = null;
    });
  }

  const more = formatLabel(labels.moreGroups, { count: fit.away.length });
  const moreSaid = fit.state === null ? more : `${more}, ${labels[STATES[fit.state].word]}`;
  const context = useMemo<BarContext>(() => ({ away: fit.away, list, watch, changed }), [fit.away, list, watch, changed]);

  return (
    <footer ref={barRef} className={`dotab-bottombar${className ? ` ${className}` : ''}`} aria-label={label ?? labels.bottomBar} onKeyDown={onListKey} onClickCapture={onListPress} onClick={onListPress} onFocus={(event) => { held.current = event.target; }} onBlur={onBlur}>
      <div ref={groupsRef} className="dotab-bottombar__groups">
        <BottomBarContext.Provider value={context}>{children}</BottomBarContext.Provider>
      </div>
      <button
        ref={moreRef}
        type="button"
        className={`dotab-bottombar__more${fit.away.length === 0 ? ' dotab-bottombar__more--none' : ''}`}
        data-state={fit.state ?? undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={moreSaid}
        title={moreSaid}
        onClick={(event) => {
          if (open) {
            close();
            return;
          }
          const at = event.currentTarget.getBoundingClientRect();
          // What is written in a style is drawn larger or smaller by the property `zoom`, the window's own size is not.
          const zoom = at.width / event.currentTarget.offsetWidth || 1;
          setPlace({
            bottom: (window.innerHeight - at.top) / zoom,
            right: Math.max(4, window.innerWidth - at.right) / zoom,
            maxHeight: (at.top - 4) / zoom,
            maxWidth: `min(28rem, ${(window.innerWidth - 8) / zoom}px)`,
          });
        }}
      >
        {fit.state !== null && <span className="dotab-bottombar__mark" aria-hidden="true">{STATES[fit.state].mark}</span>}
        <span aria-hidden="true">+{fit.away.length}</span>
      </button>
      {open && <div ref={setList} id={listId} className="dotab-bottombar__list" role="dialog" aria-label={more} tabIndex={-1} style={place} />}
    </footer>
  );
}

/** Whether a part of the bar is out of the page or out of sight, and so cannot have the keyboard. */
function isGone(part: HTMLElement): boolean {
  return !part.isConnected || part.closest('.dotab-bottombar__group--away, .dotab-bottombar__more--none') !== null;
}

/** What can be pressed in the open list, in order. */
function pressable(list: HTMLElement): HTMLElement[] {
  return [...list.querySelectorAll<HTMLElement>('button.dotab-bottombar__item, a.dotab-bottombar__item')];
}

/** What a group of the bottom bar takes: its label, its place in line when room is short, and its items. */
export interface BottomBarGroupProps {
  /** A short word before the items: what they are of ("Line 1", "This PC"). */
  readonly label?: string;
  /** Which groups stay when not all fit: the higher the longer. 0 unless given; of equals the one further left stays. */
  readonly priority?: number;
  /** `BottomBarItem`s, in the order drawn. While the bar's list is open a group put away is drawn a second time, in it: give nothing in it an id. */
  readonly children?: ReactNode;
}

/** Figures of the bottom bar that belong together, closed by a rule. A group stands on the bar whole or not at all. */
export function BottomBarGroup({ label, priority = 0, children }: BottomBarGroupProps) {
  const bar = useContext(BottomBarContext);
  const id = useId();
  const ref = useRef<HTMLDivElement | null>(null);
  const { watch, changed } = bar ?? {};
  useCommitEffect(() => watch?.(ref.current!), [watch]);
  useCommitEffect(() => changed?.(), [changed, priority]);

  const away = bar?.away.includes(id) === true;
  const role = label === undefined ? undefined : 'group';
  const drawn = (
    <>
      {label !== undefined && <span className="dotab-bottombar__label" aria-hidden="true">{label}</span>}
      {children}
    </>
  );
  // A group put away keeps its place out of sight, where the bar goes on measuring it.
  return (
    <>
      <div
        ref={ref}
        className={`dotab-bottombar__group${away ? ' dotab-bottombar__group--away' : ''}`}
        role={role}
        aria-label={label}
        data-group={id}
        data-priority={priority}
      >
        {drawn}
      </div>
      {away && bar !== null && bar.list !== null && createPortal(
        <div className="dotab-bottombar__group dotab-bottombar__group--listed" role={role} aria-label={label} data-listed={id}>{drawn}</div>,
        bar.list,
      )}
    </>
  );
}

/** What an item of the bottom bar takes: a figure, what it is of, how it stands, and what a press does. */
export interface BottomBarItemProps {
  /** What the figure is of: a short word before it. */
  readonly label?: string;
  /** The figure, as the program writes it. `null`, `undefined`, an empty text and `NaN` are a figure it does not have: a dash is drawn, and "No value" read out. */
  readonly value: string | number | null | undefined;
  readonly unit?: string;
  /**
   * The longest text the value takes (`'100.0'`): its room is kept, so that nothing beside it moves as
   * the figure changes. Where the unit changes with the figure (kB/s, MB/s), write it in the value, and here.
   */
  readonly reserve?: string;
  /** How the figure stands. An item whose state may change gives `'ok'` while all is well, so that its mark's room is always taken. A figure that is not there is never `'ok'`: its mark's room stays empty, and no state is read. The other three stand with it, for a figure whose loss is itself the trouble. */
  readonly state?: BottomBarState;
  /**
   * The tooltip: what the figure means, in full. A screen reader is told it too. An item with nothing to press is no
   * stop of the keyboard, so nobody who sees the bar but has no mouse finds its tooltip: what they must know stands in `label`.
   */
  readonly title?: string;
  /** Makes the item a button or, with `href`, goes with the press of its link. */
  readonly onClick?: (event: ReactMouseEvent<HTMLElement>) => void;
  /** Makes the item a link. */
  readonly href?: string;
}

/**
 * One figure of the bottom bar: a label, a value in figures of one width, a unit and a state, each but the
 * value as wanted. It is plain text, a button with `onClick`, or a link with `href`. A screen reader is
 * told all of it at once, "Load, 42 %, Warning", when a person comes to it and not as it changes; the tooltip of
 * plain text comes after it each time ("Load, 42 %, Warning, Of all processors"), so keep that short.
 */
export function BottomBarItem({ label, value, unit, reserve, state, title, onClick, href }: BottomBarItemProps) {
  const labels = useDotabLabels();
  const changed = useContext(BottomBarContext)?.changed;
  const none = value === null || value === undefined || value === '' || Number.isNaN(value);
  // A figure that is not there is not good: a program's `load > 90 ? 'danger' : 'ok'` says 'ok' of no load at all.
  // That it is lost may well be a warning, so every other state stays.
  const stands = none && state === 'ok' ? undefined : state;
  // What can be pressed is another element than what cannot, and the keyboard may have been on it.
  useCommitEffect(() => changed?.(), [changed, stands, href === undefined, onClick === undefined]);
  const figure = none ? labels.noValue : unit === undefined ? String(value) : `${value} ${unit}`;
  const said = [label, figure, stands === undefined ? undefined : labels[STATES[stands].word]].filter((part) => part !== undefined).join(', ');
  const plain = href === undefined && onClick === undefined;
  const item = {
    className: 'dotab-bottombar__item',
    'data-state': stands,
    title,
    children: (
      <>
        {state !== undefined && <span className="dotab-bottombar__mark" aria-hidden="true">{stands !== undefined && STATES[stands].mark}</span>}
        {label !== undefined && <span className="dotab-bottombar__label" aria-hidden="true">{label}</span>}
        <span className={`dotab-bottombar__value${none ? ' dotab-bottombar__value--none' : ''}`} data-reserve={reserve} aria-hidden="true">{none ? NOTHING : value}</span>
        {unit !== undefined && <span className="dotab-bottombar__unit" aria-hidden="true">{unit}</span>}
        <span className="dotab-bottombar__said">{plain && title !== undefined ? `${said}, ${title}` : said}</span>
      </>
    ),
  };
  if (href !== undefined) return <a {...item} href={href} onClick={onClick} />;
  if (onClick !== undefined) return <button {...item} type="button" onClick={onClick} />;
  return <span {...item} />;
}
