import { useState } from 'react';

import { canJoinLinkGroup } from '../core/linkGroups.ts';
import type { LinkGroup } from '../core/session.ts';
import { useDotabLabels, useDotabSettings } from './context.tsx';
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
  const [renameDraft, setRenameDraft] = useState<string | null>(null);

  function commitRename() {
    if (current && renameDraft !== null && renameDraft.trim().length > 0 && renameDraft !== current.name) {
      props.onRenameGroup(current.id, renameDraft);
    }
    setRenameDraft(null);
  }

  return (
    <div className={`dotab-link-control${props.inHeading ? ' dotab-link-control--heading' : ''}`}>
      <label className="dotab-field dotab-field--inline">
        <span className="dotab-field__label">{labels.linkGroup}</span>
        {/* A group's option carries its id behind a prefix, so no id a stored session holds can
            be taken for "none" or for "new". */}
        <select
          value={current ? `g:${current.id}` : ''}
          onChange={(event) => {
            const chosen = event.target.value;
            if (chosen === '+new') props.onCreateGroup();
            else props.onSetGroup(chosen.startsWith('g:') ? chosen.slice(2) : null);
          }}
          title={labels.linkGroup}
        >
          <option value="">{labels.noLinkGroup}</option>
          {props.linkGroups.map((group) => (
            <option key={group.id} value={`g:${group.id}`}>{group.name}</option>
          ))}
          <option value="+new">{labels.newLinkGroup}</option>
        </select>
      </label>
      {current && (
        <span className="dotab-link-control__current">
          <span
            className={`dotab-link-badge dotab-link-badge--${paletteSlot(current.paletteIndex, palette.length)}`}
            aria-hidden="true"
          />
          <input
            className="dotab-link-control__rename"
            value={renameDraft ?? current.name}
            onChange={(event) => setRenameDraft(event.target.value)}
            onBlur={commitRename}
            onKeyDown={(event) => {
              if (event.key === 'Enter') commitRename();
            }}
            aria-label={labels.renameLinkGroup}
            title={labels.renameLinkGroup}
          />
        </span>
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
