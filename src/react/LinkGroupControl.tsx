import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { canJoinLinkGroup } from '../core/linkGroups.ts';
import { placeMenu, type MenuPlacement } from '../core/placement.ts';
import type { LinkGroup } from '../core/session.ts';
import { formatLabel } from '../locales/labels.ts';
import { OwnSelect } from './OwnSelect.tsx';
import { useDotabLabels, useDotabSettings } from './context.tsx';
import { DeskMenu, type DeskMenuItem } from './DeskMenu.tsx';
import { useTab } from './tab.tsx';
import { paletteSlot } from './types.ts';

/**
 * What the link-group control takes: the groups on offer, the current one, and a callback for each
 * thing it does.
 */
export interface LinkGroupControlProps {
  /** The groups on offer. */
  readonly linkGroups: readonly LinkGroup[];
  /** The group this tab currently belongs to, or `null`. */
  readonly currentGroupId: string | null;
  /** Join the named group, or leave with `null`. */
  readonly onSetGroup: (groupId: string | null) => void;
  /** "New group": the caller closes over what the group is over and what it starts from. */
  readonly onCreateGroup: () => void;
  readonly onRenameGroup: (groupId: string, name: string) => void;
  /**
   * Drawn in a window's heading rather than in a surface: compact, its label kept for a screen
   * reader alone (`dotab-link-control--heading`).
   */
  readonly inHeading?: boolean;
  /**
   * One small button in place of the select and the name's field, as the heading of a collapsed desk
   * draws it (`dotab-link-control--compact`): the current group's mark, or a link where there is
   * none, opening a menu of the same choices. A group is renamed where the control is whole.
   */
  readonly compact?: boolean;
  /** Shown but not to be used: there is no tab it could link. Its tooltip says so. */
  readonly disabled?: boolean;
  /** The tab it speaks of, where it stands apart from it: a menu open for one tab closes as another takes its place. */
  readonly tabId?: string;
  /** The name of the tab it speaks of, where it stands apart from it. */
  readonly tabName?: string;
}

/**
 * The link-group control a linkable surface carries: join a group, leave it, start a new group,
 * and rename the current one, each a dispatch handed down as a prop. The strip badge shows the
 * same group by tint and name; this is where it is driven from. The only local state is the
 * rename draft, which is presentation until committed.
 */
export function LinkGroupControl(props: LinkGroupControlProps) {
  const labels = useDotabLabels();
  const { palette } = useDotabSettings().linkGroups;
  const current = props.linkGroups.find((group) => group.id === props.currentGroupId) ?? null;
  // The group whose name is being changed; its field stands in the select's place.
  const [renamed, setRenamed] = useState<string | null>(null);
  const penRef = useRef<HTMLButtonElement | null>(null);
  const toPen = useRef(false);
  const renaming = current !== null && renamed === current.id;
  // The group gone, or another in its place: the field went with it, and does not come back by itself.
  useEffect(() => setRenamed(null), [current?.id]);
  useEffect(() => {
    if (renaming || !toPen.current) return;
    toPen.current = false;
    penRef.current?.focus();
  }, [renaming]);

  if (props.compact) return <CompactLinkGroupControl {...props} />;

  const penName = current === null ? '' : formatLabel(labels.renameLinkGroupNamed, { group: current.name });
  return (
    <div className={`dotab-link-control${props.inHeading ? ' dotab-link-control--heading' : ''}`}>
      {current && (
        <span className="dotab-link-control__current">
          <span className={`dotab-link-badge dotab-link-badge--${paletteSlot(current.paletteIndex, palette.length)}`} aria-hidden="true" />
        </span>
      )}
      {renaming && current !== null ? (
        <RenameField
          name={current.name}
          onDone={(next, byKey) => {
            if (next !== null) props.onRenameGroup(current.id, next);
            toPen.current = byKey;
            setRenamed(null);
          }}
        />
      ) : (
        <label className="dotab-field dotab-field--inline">
          <span className="dotab-field__label">{labels.linkGroup}</span>
          {/* A group's option carries its id behind a prefix, so no id a stored session holds can
              be taken for "none" or for "new". */}
          <OwnSelect
            value={current ? `g:${current.id}` : ''}
            disabled={props.disabled}
            onChange={(event) => {
              const chosen = event.target.value;
              if (chosen === '+new') props.onCreateGroup();
              else props.onSetGroup(chosen.startsWith('g:') ? chosen.slice(2) : null);
            }}
            title={props.disabled ? labels.cannotLink : current?.name ?? labels.linkGroup}
          >
            <option value="">{labels.noLinkGroup}</option>
            {props.linkGroups.map((group) => (
              <option key={group.id} value={`g:${group.id}`}>{group.name}</option>
            ))}
            <option value="+new">{labels.newLinkGroup}</option>
          </OwnSelect>
        </label>
      )}
      {current && !renaming && (
        <button
          ref={penRef}
          type="button"
          className="dotab-link-control__pen"
          aria-label={penName}
          title={penName}
          onClick={() => setRenamed(current.id)}
        >
          <PenMark />
        </button>
      )}
    </div>
  );
}

/**
 * The control as one dot in the group's colour, a ring for none (`dotab-link-control--dot`), for a place
 * without room for the whole one: pressed, it opens the groups to choose from as a menu, with a pen beside
 * the one in force that turns its line into a field. Up and Down open it too, and go through the entries, the
 * pen among them, Home and End to the ends, a letter to the next entry that begins with it, Enter chooses;
 * Escape and Tab close it and give the keyboard back to the dot. While the field is open it is a group, not a
 * menu, which may hold no field.
 */
export function LinkGroupDot(props: LinkGroupControlProps) {
  const labels = useDotabLabels();
  const { palette } = useDotabSettings().linkGroups;
  const current = props.linkGroups.find((group) => group.id === props.currentGroupId) ?? null;
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [placement, setPlacement] = useState<MenuPlacement | null>(null);
  // The name being typed, or `null` while the field is not open.
  const [name, setName] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const toPen = useRef(false);
  const close = (restore: boolean) => {
    // Left before the menu goes: a field that goes with it is told of no leaving, and what was typed is kept.
    if (panelRef.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    setAnchor(null);
    setPlacement(null);
    setName(null);
    if (restore) buttonRef.current?.focus();
  };
  const entries = () => [...(panelRef.current?.querySelectorAll<HTMLElement>('button') ?? [])];

  // Placed before the first paint, by its own size, so that it stands inside the viewport; and again as what it
  // holds changes its size (a longer name).
  useLayoutEffect(() => {
    const box = panelRef.current?.getBoundingClientRect();
    if (anchor === null || box === undefined) return;
    // Above an on-screen keyboard, which some browsers lay over the page; a page zoomed by two fingers is no such case.
    const seen = window.visualViewport;
    const height = seen && Math.abs(seen.scale - 1) < 0.01 ? Math.min(window.innerHeight, seen.offsetTop + seen.height) : window.innerHeight;
    setPlacement(placeMenu(anchor, { width: box.width, height: box.height }, { width: window.innerWidth, height }));
  }, [anchor, name === null, props.linkGroups.map((group) => group.name).join('\n')]);
  useEffect(() => {
    if (placement === null) return;
    (panelRef.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? entries()[0])?.focus();
  }, [placement === null]);
  // The field closed by a key gives the keyboard back to the pen that opened it; closed by a press on what
  // takes no focus, to the menu, which would else stand open with no key reaching it.
  useEffect(() => {
    if (name !== null) return;
    if (toPen.current) panelRef.current?.querySelector<HTMLElement>('.dotab-link-control__pen')?.focus();
    else if (panelRef.current !== null && placement !== null && !panelRef.current.contains(document.activeElement)) panelRef.current.focus();
    toPen.current = false;
  }, [name]);
  useEffect(() => setName(null), [current?.id]);
  // What it was opened for is gone: another tab is in front, or one that cannot be linked.
  useEffect(() => {
    if (anchor !== null) close(panelRef.current?.contains(document.activeElement) === true);
  }, [props.tabId, props.disabled]);
  useEffect(() => {
    if (anchor === null) return;
    const onPress = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) close(false);
    };
    // While a name is typed the menu is placed again instead: the keyboard of a phone, which its field brings
    // up, makes the page or what is seen of it lower. Without the dot (the program shows the whole control
    // at this width) there is no place for it.
    const placeAgain = () => {
      const box = buttonRef.current?.getBoundingClientRect();
      if (!panelRef.current?.querySelector('input') || !box || box.width === 0) return false;
      setAnchor(box);
      return true;
    };
    const onResize = () => {
      if (!placeAgain()) close(panelRef.current?.contains(document.activeElement) === true);
    };
    document.addEventListener('pointerdown', onPress, true);
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', placeAgain);
    return () => {
      document.removeEventListener('pointerdown', onPress, true);
      window.removeEventListener('resize', onResize);
      window.visualViewport?.removeEventListener('resize', placeAgain);
    };
  }, [anchor === null]);

  const said = props.disabled ? labels.cannotLink : current === null ? labels.noLinkGroup : `${labels.linkGroup}: ${current.name}`;
  const entry = (id: string, label: string, swatch: number | null | undefined, checked: boolean | undefined, choose: () => void) => (
    <button
      key={id}
      type="button"
      role={name !== null ? undefined : checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={name !== null ? undefined : checked}
      tabIndex={-1}
      className="dotab-menu__item"
      data-menu-item={id}
      onClick={() => {
        close(true);
        choose();
      }}
    >
      {swatch !== undefined && <span className={`dotab-link-badge dotab-link-badge--${swatch ?? 'none'}`} aria-hidden="true" />}
      <span className="dotab-menu__label">{label}</span>
    </button>
  );
  return (
    <div className="dotab-link-control dotab-link-control--dot">
      <button
        ref={buttonRef}
        type="button"
        className="dotab-link-control__dot"
        aria-haspopup={props.disabled ? undefined : 'menu'}
        aria-expanded={props.disabled ? undefined : anchor !== null}
        // Not `disabled`: it says why it does nothing to whoever comes to it by the keyboard too.
        aria-disabled={props.disabled || undefined}
        aria-label={props.tabName ? `${props.tabName}, ${said}` : said}
        title={said}
        onClick={(event) => {
          if (props.disabled) return;
          if (anchor === null) setAnchor(event.currentTarget.getBoundingClientRect());
          else close(true);
        }}
        onKeyDown={(event) => {
          if (props.disabled || anchor !== null || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
          event.preventDefault();
          setAnchor(event.currentTarget.getBoundingClientRect());
        }}
      >
        <span className={`dotab-link-badge dotab-link-badge--${current === null ? 'none' : paletteSlot(current.paletteIndex, palette.length)}`} aria-hidden="true" />
      </button>
      {anchor !== null && createPortal(
        <div
          ref={panelRef}
          className="dotab-menu dotab-menu--roomy dotab-link-panel"
          role={name === null ? 'menu' : 'group'}
          aria-label={labels.linkGroup}
          data-menu="link"
          tabIndex={-1}
          style={placement === null ? { left: 0, top: 0, visibility: 'hidden' } : { left: placement.left, top: placement.top, maxHeight: placement.maxHeight }}
          onKeyDown={(event) => {
            // What is typed in the field is the field's, but for the Tab that leaves the menu.
            if (event.target instanceof HTMLInputElement && event.key !== 'Tab') return;
            const all = entries();
            const at = all.indexOf(document.activeElement as HTMLElement);
            const go = (index: number) => all[(index + all.length) % all.length]?.focus();
            if (event.key === 'ArrowDown') go(at + 1);
            else if (event.key === 'ArrowUp') go(at < 0 ? -1 : at - 1);
            else if (event.key === 'Home') go(0);
            else if (event.key === 'End') go(-1);
            else if (event.key === 'Escape') close(true);
            else if (event.key === 'Tab') {
              // On from the dot, as from any menu: this one stands at the end of the page.
              close(true);
              return;
            } else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
              const begins = (item: HTMLElement) => item.textContent?.toLocaleLowerCase().startsWith(event.key.toLocaleLowerCase()) === true;
              [...all.slice(at + 1), ...all.slice(0, at + 1)].find(begins)?.focus();
            } else return;
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          {entry('none', labels.noLinkGroup, null, current === null, () => { if (current !== null) props.onSetGroup(null); })}
          {props.linkGroups.map((group) => {
            const swatch = paletteSlot(group.paletteIndex, palette.length);
            // Behind a prefix, so no id a stored session holds can be taken for "none" or for "new".
            if (group.id !== current?.id) return entry(`g:${group.id}`, group.name, swatch, false, () => props.onSetGroup(group.id));
            const penName = formatLabel(labels.renameLinkGroupNamed, { group: group.name });
            return (
              <div key={group.id} className="dotab-link-panel__current" role="none">
                {name === null ? (
                  <>
                    {entry(`g:${group.id}`, group.name, swatch, true, () => {})}
                    <button type="button" role="menuitem" tabIndex={-1} className="dotab-link-control__pen" aria-label={penName} title={penName} onClick={() => setName(group.name)}>
                      <PenMark />
                    </button>
                  </>
                ) : (
                  <>
                    <span className={`dotab-link-badge dotab-link-badge--${swatch}`} aria-hidden="true" />
                    <RenameField
                      name={group.name}
                      onDone={(next, byKey) => {
                        if (next !== null) props.onRenameGroup(group.id, next);
                        toPen.current = byKey;
                        setName(null);
                      }}
                    />
                  </>
                )}
              </div>
            );
          })}
          {entry('+new', labels.newLinkGroup, undefined, undefined, props.onCreateGroup)}
        </div>,
        document.body,
      )}
    </div>
  );
}

/**
 * The field that renames a group, opened by its pen: Enter keeps what was typed, and so does leaving it (a
 * press elsewhere, another window of the browser); Escape alone leaves the name as it was. `onDone` hears
 * the new name, or `null` for none.
 */
function RenameField({ name, onDone }: { readonly name: string; readonly onDone: (next: string | null, byKey: boolean) => void }) {
  const labels = useDotabLabels();
  const [draft, setDraft] = useState(name);
  // The name the field opened with: one given to the group elsewhere meanwhile is not taken back by a field left as it was.
  const [opened] = useState(name);
  // The field goes as it is done, which some browsers tell as its being left once more.
  const over = useRef(false);
  const done = (keep: boolean, byKey: boolean) => {
    if (over.current) return;
    over.current = true;
    onDone(keep && draft.trim() !== '' && draft !== opened ? draft : null, byKey);
  };
  return (
    <input
      className="dotab-link-control__rename"
      autoFocus
      onFocus={(event) => event.target.select()}
      value={draft}
      aria-label={labels.renameLinkGroup}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => done(true, false)}
      onKeyDown={(event) => {
        // A key of a composition is the input method's alone: neither the field's nor anything's around it. Safari
        // sends the Enter that ends one after its end, and tells it by the code 229.
        if (event.nativeEvent.isComposing || event.keyCode === 229) {
          event.stopPropagation();
          return;
        }
        if (event.key === 'Enter' || event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          done(event.key === 'Enter', true);
        }
      }}
    />
  );
}

/** The pen that opens a name to be changed. */
function PenMark() {
  return (
    <svg className="dotab-link-control__mark" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 13l.7-2.9 7-7 2.2 2.2-7 7zM9.4 4.4l2.2 2.2" />
    </svg>
  );
}

/** The control as one button and a menu: `LinkGroupControl` with `compact`. */
function CompactLinkGroupControl(props: LinkGroupControlProps) {
  const labels = useDotabLabels();
  const { palette } = useDotabSettings().linkGroups;
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [menuAt, setMenuAt] = useState<DOMRect | null>(null);
  const current = props.linkGroups.find((group) => group.id === props.currentGroupId) ?? null;
  // The button has no words of its own: its name and its tooltip say the group the tab is in.
  const name = current === null ? labels.noLinkGroup : `${labels.linkGroup}: ${current.name}`;
  const choices: readonly DeskMenuItem[] = [
    { id: 'none', label: labels.noLinkGroup, swatch: null, checked: current === null, onSelect: () => { if (current !== null) props.onSetGroup(null); } },
    ...props.linkGroups.map((group) => ({
      // Behind a prefix, so no id a stored session holds can be taken for "none" or for "new".
      id: `g:${group.id}`,
      label: group.name,
      swatch: paletteSlot(group.paletteIndex, palette.length),
      checked: group.id === current?.id,
      onSelect: () => { if (group.id !== current?.id) props.onSetGroup(group.id); },
    })),
    { id: '+new', label: labels.newLinkGroup, separated: true, onSelect: props.onCreateGroup },
  ];
  return (
    <div className="dotab-link-control dotab-link-control--compact">
      <button
        ref={buttonRef}
        type="button"
        className="dotab-link-control__button"
        aria-haspopup="menu"
        aria-expanded={menuAt !== null}
        aria-label={name}
        title={name}
        onClick={(event) => setMenuAt(menuAt === null ? event.currentTarget.getBoundingClientRect() : null)}
      >
        {current === null ? (
          <svg className="dotab-link-control__mark" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M6.5 9.5l3-3M7 4.5l1.4-1.4a3.2 3.2 0 0 1 4.5 4.5L11.5 9M9 11.5l-1.4 1.4a3.2 3.2 0 0 1-4.5-4.5L4.5 7" />
          </svg>
        ) : (
          <span className={`dotab-link-badge dotab-link-badge--${paletteSlot(current.paletteIndex, palette.length)}`} aria-hidden="true" />
        )}
      </button>
      {menuAt !== null && (
        <DeskMenu
          kind="link"
          label={labels.linkGroup}
          anchor={menuAt}
          opener={buttonRef.current}
          items={choices}
          onClose={(restoreFocus) => {
            setMenuAt(null);
            if (restoreFocus) buttonRef.current?.focus();
          }}
        />
      )}
    </div>
  );
}

/**
 * What a tab's own link-group control takes: what the tab is over, and the shared state a new
 * group starts from.
 */
export interface TabLinkGroupControlProps<G = unknown> {
  /**
   * What this tab is over (a document's id), or `null` when it may link with anything. Only
   * groups over the same thing are offered, and a group made here is over it.
   */
  readonly scope?: string | null;
  /** The shared state a group made from this tab starts with: where this tab stands now. */
  readonly shared: G | (() => G);
}

/**
 * The link-group control of the tab it is rendered in: `LinkGroupControl` wired to `useTab`. A
 * surface that can be linked puts this in its toolbar and reads `useTab().linkGroup` for what
 * the group shares.
 */
export function TabLinkGroupControl<G = unknown>({ scope = null, shared }: TabLinkGroupControlProps<G>) {
  const tab = useTab<unknown, G>();
  // The group the tab is in is always listed, whatever it is over, so the control can show it.
  const offered = tab.linkGroups.filter((group) => group.id === tab.linkGroup?.id || canJoinLinkGroup(group, scope));
  return (
    <LinkGroupControl
      linkGroups={offered}
      currentGroupId={tab.linkGroup?.id ?? null}
      onSetGroup={tab.joinLinkGroup}
      onCreateGroup={() =>
        tab.createLinkGroup({ scope, shared: typeof shared === 'function' ? (shared as () => G)() : shared })}
      onRenameGroup={tab.renameLinkGroup}
    />
  );
}
