import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { canJoinLinkGroup } from '../core/linkGroups.ts';
import type { LinkGroup } from '../core/session.ts';
import { formatLabel } from '../locales/labels.ts';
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
  // The name being typed, of the group it was opened for; `null` while the field is not open.
  const [draft, setDraft] = useState<{ readonly groupId: string; readonly name: string } | null>(null);
  const penRef = useRef<HTMLButtonElement | null>(null);
  const giveBack = useRef(false);
  const renaming = current !== null && draft?.groupId === current.id ? draft : null;
  useEffect(() => {
    if (renaming !== null || !giveBack.current) return;
    giveBack.current = false;
    penRef.current?.focus();
  });

  if (props.compact) return <CompactLinkGroupControl {...props} />;

  const penName = current === null ? '' : formatLabel(labels.renameLinkGroupNamed, { group: current.name });
  return (
    <div className={`dotab-link-control${props.inHeading ? ' dotab-link-control--heading' : ''}`}>
      {current && (
        <span
          className={`dotab-link-badge dotab-link-badge--${paletteSlot(current.paletteIndex, palette.length)}`}
          aria-hidden="true"
        />
      )}
      {renaming !== null && current !== null ? (
        <input
          className="dotab-link-control__rename"
          // Opened by the pen, which had the keyboard.
          autoFocus
          onFocus={(event) => event.target.select()}
          value={renaming.name}
          onChange={(event) => setDraft({ groupId: current.id, name: event.target.value })}
          // Left without Enter the name stays as it was.
          onBlur={() => setDraft(null)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter' && renaming.name.trim() !== '' && renaming.name !== current.name) props.onRenameGroup(current.id, renaming.name);
            giveBack.current = true;
            setDraft(null);
          }}
          aria-label={labels.renameLinkGroup}
        />
      ) : (
        <label className="dotab-field dotab-field--inline">
          <span className="dotab-field__label">{labels.linkGroup}</span>
          {/* A group's option carries its id behind a prefix, so no id a stored session holds can
              be taken for "none" or for "new". */}
          <select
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
          </select>
        </label>
      )}
      {current && renaming === null && (
        <button
          ref={penRef}
          type="button"
          className="dotab-link-control__pen"
          aria-label={penName}
          title={penName}
          onClick={() => setDraft({ groupId: current.id, name: current.name })}
        >
          <svg className="dotab-link-control__mark" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 13l.7-2.9 7-7 2.2 2.2-7 7zM9.4 4.4l2.2 2.2" />
          </svg>
        </button>
      )}
    </div>
  );
}

/**
 * The control as one dot in the group's colour, a ring for none: pressed it opens the groups to choose
 * from, and a pen beside the one in force that turns its line into a field.
 */
export function LinkGroupDot(props: LinkGroupControlProps) {
  const labels = useDotabLabels();
  const { palette } = useDotabSettings().linkGroups;
  const current = props.linkGroups.find((group) => group.id === props.currentGroupId) ?? null;
  const [at, setAt] = useState<{ readonly top: number; readonly right: number } | null>(null);
  const [name, setName] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const close = (restore: boolean) => {
    setAt(null);
    setName(null);
    if (restore) buttonRef.current?.focus();
  };
  useEffect(() => {
    if (at === null) return;
    panelRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const onPress = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setAt(null);
      setName(null);
    };
    document.addEventListener('pointerdown', onPress, true);
    return () => document.removeEventListener('pointerdown', onPress, true);
  }, [at]);
  const said = props.disabled ? labels.cannotLink : current === null ? labels.noLinkGroup : `${labels.linkGroup}: ${current.name}`;
  const row = (id: string, label: string, swatch: number | null | undefined, checked: boolean, choose: () => void) => (
    <button
      key={id}
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      className="dotab-menu__item"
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
        aria-haspopup="menu"
        aria-expanded={at !== null}
        aria-label={!props.tabName ? said : `${props.tabName}, ${said}`}
        title={said}
        disabled={props.disabled}
        onClick={(event) => {
          if (at !== null) return close(false);
          const box = event.currentTarget.getBoundingClientRect();
          setAt({ top: box.bottom + 4, right: Math.max(8, window.innerWidth - box.right - 80) });
        }}
      >
        <span className={`dotab-link-badge dotab-link-badge--${current === null ? 'none' : paletteSlot(current.paletteIndex, palette.length)}`} aria-hidden="true" />
      </button>
      {at !== null && createPortal(
        <div
          ref={panelRef}
          className="dotab-menu dotab-menu--roomy dotab-link-panel"
          role="menu"
          aria-label={labels.linkGroup}
          data-menu="link"
          style={{ top: at.top, right: at.right }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') close(true);
          }}
        >
          {row('none', labels.noLinkGroup, null, current === null, () => { if (current !== null) props.onSetGroup(null); })}
          {props.linkGroups.map((group) => {
            const swatch = paletteSlot(group.paletteIndex, palette.length);
            if (group.id !== current?.id) return row(group.id, group.name, swatch, false, () => props.onSetGroup(group.id));
            return (
              <div key={group.id} className="dotab-link-panel__current">
                {name === null ? (
                  <>
                    {row(group.id, group.name, swatch, true, () => {})}
                    <button type="button" className="dotab-link-control__pen" aria-label={formatLabel(labels.renameLinkGroupNamed, { group: group.name })} title={formatLabel(labels.renameLinkGroupNamed, { group: group.name })} onClick={() => setName(group.name)}>
                      <PenMark />
                    </button>
                  </>
                ) : (
                  <>
                    <span className={`dotab-link-badge dotab-link-badge--${swatch}`} aria-hidden="true" />
                    <input
                      className="dotab-link-control__rename"
                      autoFocus
                      onFocus={(event) => event.target.select()}
                      value={name}
                      aria-label={labels.renameLinkGroup}
                      onChange={(event) => setName(event.target.value)}
                      onBlur={() => setName(null)}
                      onKeyDown={(event) => {
                        if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
                        event.preventDefault();
                        event.stopPropagation();
                        if (event.key === 'Enter' && name.trim() !== '' && name !== group.name) props.onRenameGroup(group.id, name);
                        setName(null);
                      }}
                    />
                  </>
                )}
              </div>
            );
          })}
          {row('+new', labels.newLinkGroup, undefined, false, props.onCreateGroup)}
        </div>,
        document.body,
      )}
    </div>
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
