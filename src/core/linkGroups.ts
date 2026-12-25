/**
 * Link groups: named sets of tabs that move together.
 *
 * ## The group is the single source of truth
 *
 * A link group holds the state its members share (`shared`: a cursor, a scroll position, a
 * selection, whatever the program's tabs follow each other by). Any member may drive it: a change
 * from one tab updates the group, and every other member follows by deriving what it shows from
 * the group. A tab that is not a member cannot drive the group, which is what keeps "the others
 * follow" well defined. The state is part of the session, so it survives a reload; what should
 * not (a scroll position in pixels, a zoom) is the rendering layer's transient shared state.
 *
 * ## Groups are made on demand
 *
 * There is no fixed set. A group is created when a tab asks for one, named from an ordered palette
 * (`palette.ts`), renamed by a person, and pruned when its last member leaves. A group may be
 * scoped to one thing (a document, a dataset); two or more groups over the same thing are
 * permitted, since a person comparing two regions of one document wants two independent cursors.
 *
 * Plain TypeScript with no dependency (no React, no DOM), tested directly under `node --test`.
 */

import { sameValue } from './equality.ts';
import { LINK_GROUP_PALETTE, allocatePaletteName, paletteSlot, type PaletteName } from './palette.ts';
import { findTab, type LinkGroup, type Session, type TabRecord } from './session.ts';

/** The group holding `tabId`, or `null` when the tab is linked to none. */
export function linkGroupOf<S, G>(session: Session<S, G>, tabId: string): LinkGroup<G> | null {
  return session.linkGroups.find((group) => group.members.includes(tabId)) ?? null;
}

/**
 * Whether a tab over `scope` belongs in `group`: a group scoped to one thing takes tabs over that
 * thing alone, and an unscoped group takes any tab. The membership operations do not ask this;
 * the control that offers groups to a tab does, so a program may still link across scopes when it
 * means to.
 */
export function canJoinLinkGroup(group: Pick<LinkGroup, 'scope'>, scope: string | null): boolean {
  return group.scope === null || group.scope === scope;
}

/** The next fresh group id: `lg-N` past the highest such id in use. */
function nextGroupId(existing: readonly LinkGroup[]): string {
  const highest = existing.reduce((max, group) => {
    const match = /^lg-(\d+)$/.exec(group.id);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `lg-${highest + 1}`;
}

function withGroup<S, G>(session: Session<S, G>, updated: LinkGroup<G>): Session<S, G> {
  return {
    ...session,
    linkGroups: session.linkGroups.map((group) => (group.id === updated.id ? updated : group)),
  };
}

/**
 * Moves a tab's link-group membership: it leaves whichever group holds it, joins `groupId` when
 * one is named, and a group emptied by the move is pruned. Joining an unknown group is a no-op
 * (same reference), as is naming the group the tab is already in, or a tab that is not open.
 */
export function setTabLinkGroup<S, G>(
  session: Session<S, G>,
  args: { readonly tabId: string; readonly groupId: string | null },
): Session<S, G> {
  if (!findTab(session, args.tabId)) return session;
  const current = linkGroupOf(session, args.tabId);
  if ((current?.id ?? null) === args.groupId) return session;
  if (args.groupId !== null && !session.linkGroups.some((group) => group.id === args.groupId)) return session;

  const moved = session.linkGroups
    .map((group) => {
      if (group.id === args.groupId) return { ...group, members: [...group.members, args.tabId] };
      if (!group.members.includes(args.tabId)) return group;
      return { ...group, members: group.members.filter((member) => member !== args.tabId) };
    })
    .filter((group) => group.members.length > 0);
  return { ...session, linkGroups: moved };
}

/**
 * What `createLinkGroupWithTab` takes: the tab, what the group is over, and the state it starts
 * from.
 */
export interface CreateLinkGroupArgs<G = unknown> {
  readonly tabId: string;
  /** What the group is over, or `null` (the default) for a group any tab may join. */
  readonly scope?: string | null;
  /** The state the members start from. */
  readonly shared: G;
  /**
   * The names to draw the group's from, one for each of the palette's eight tints in order: the
   * interface's language (`linkGroupNames` of a label set). The palette's English names unless
   * given, or when the list is not eight names long.
   */
  readonly names?: readonly string[];
  /**
   * A palette of the program's own in place of the eight, when no `names` are given: the name of each
   * tint, as many as there are. The new group takes the tint the fewest groups hold, the first of
   * them, whatever those groups are called; a name another group has already is given a number.
   * `linkGroupNamesFor` makes it from the settings.
   */
  readonly palette?: readonly string[];
}

/**
 * The name and tint of a new group, from `names` when they are a whole palette's worth: the first
 * tint whose name is free in that language AND in English, so that a group made before the
 * language changed keeps both its name and its tint to itself.
 */
function allocateName(existing: readonly LinkGroup[], names: readonly string[] | undefined): PaletteName {
  if (names === undefined || names.length !== LINK_GROUP_PALETTE.length) return allocatePaletteName(existing);
  const taken = new Set(existing.map((group) => group.name));
  const named = (palette: readonly string[], index: number, round: number) => (round === 0 ? palette[index]! : `${palette[index]} ${round + 1}`);
  for (let ordinal = 0; ; ordinal += 1) {
    const paletteIndex = ordinal % names.length;
    const round = Math.floor(ordinal / names.length);
    const name = named(names, paletteIndex, round);
    if (!taken.has(name) && !taken.has(named(LINK_GROUP_PALETTE, paletteIndex, round))) return { name, paletteIndex };
  }
}

/** The name and tint of a new group from a palette of the program's own: the tint first, then a free name for it. */
function allocateTint(existing: readonly LinkGroup[], palette: readonly string[]): PaletteName {
  const held = palette.map((_name, index) => existing.filter((group) => paletteSlot(group.paletteIndex, palette.length) === index).length);
  const fewest = Math.min(...held);
  const paletteIndex = held.indexOf(fewest);
  const taken = new Set(existing.map((group) => group.name));
  for (let number = fewest + 1; ; number += 1) {
    const name = number === 1 ? palette[paletteIndex]! : `${palette[paletteIndex]} ${number}`;
    if (!taken.has(name)) return { name, paletteIndex };
  }
}

/**
 * Creates a fresh group with an allocated palette name (in the language of `names` when given),
 * moves the tab into it, and prunes whatever group it emptied by leaving. A tab that is not open
 * is a no-op (same reference).
 */
export function createLinkGroupWithTab<S, G>(session: Session<S, G>, args: CreateLinkGroupArgs<G>): Session<S, G> {
  if (!findTab(session, args.tabId)) return session;
  // The id is minted from the list BEFORE the move, so a group the tab empties by leaving cannot
  // have its id reused by the very group replacing it: transient state keyed on the id (a shared
  // viewport) must never carry over.
  const id = nextGroupId(session.linkGroups);
  const left = setTabLinkGroup(session, { tabId: args.tabId, groupId: null });
  const group: LinkGroup<G> = {
    id,
    ...(args.names === undefined && args.palette !== undefined && args.palette.length > 0
      ? allocateTint(left.linkGroups, args.palette)
      : allocateName(left.linkGroups, args.names)),
    scope: args.scope ?? null,
    members: [args.tabId],
    shared: args.shared,
  };
  return { ...left, linkGroups: [...left.linkGroups, group] };
}

/** Renames a group. Unknown groups, unchanged and empty names are no-ops (same reference). */
export function renameLinkGroup<S, G>(
  session: Session<S, G>,
  args: { readonly groupId: string; readonly name: string },
): Session<S, G> {
  const trimmed = args.name.trim();
  if (trimmed.length === 0) return session;
  const group = session.linkGroups.find((candidate) => candidate.id === args.groupId);
  if (!group || group.name === trimmed) return session;
  return withGroup(session, { ...group, name: trimmed });
}

/**
 * Drives the shared state of the group holding `tabId`: every other member follows. A tab in no
 * group is a no-op (same reference), since its private state lives on its own record, and an equal
 * value is a no-op too, so a write made on every render can never churn the session.
 */
export function driveLinkGroup<S, G>(
  session: Session<S, G>,
  args: { readonly tabId: string; readonly shared: G },
): Session<S, G> {
  const group = linkGroupOf(session, args.tabId);
  if (!group || sameValue(group.shared, args.shared)) return session;
  return withGroup(session, { ...group, shared: args.shared });
}

/** `driveLinkGroup` from the state the group holds now. */
export function updateLinkGroup<S, G>(
  session: Session<S, G>,
  args: { readonly tabId: string; readonly update: (shared: G) => G },
): Session<S, G> {
  const group = linkGroupOf(session, args.tabId);
  if (!group) return session;
  return driveLinkGroup(session, { tabId: args.tabId, shared: args.update(group.shared) });
}

/**
 * What `rescopeLinkGroup` takes: a member, the new scope, the shared state to start over from, and
 * what each member becomes.
 */
export interface RescopeLinkGroupArgs<S = unknown, G = unknown> {
  readonly tabId: string;
  readonly scope: string | null;
  /** The shared state the group starts from over its new scope. */
  readonly shared: G;
  /** What each member's own state becomes, so every member turns to the new thing together. */
  readonly memberState?: (tab: TabRecord<S>) => S;
}

/**
 * Points the group holding `tabId` at a DIFFERENT thing: selecting another document in one tab
 * moves every linked tab to it. Not a new mechanism: the group is still the single source of
 * truth its members derive from. Its scope changes, its shared state starts over, and each
 * member's own state is turned by `memberState`. A tab in no group, or an unchanged scope, is a
 * no-op (same reference).
 */
export function rescopeLinkGroup<S, G>(session: Session<S, G>, args: RescopeLinkGroupArgs<S, G>): Session<S, G> {
  const group = linkGroupOf(session, args.tabId);
  if (!group || group.scope === args.scope) return session;
  const rescoped = withGroup(session, { ...group, scope: args.scope, shared: args.shared });
  const memberState = args.memberState;
  if (memberState === undefined) return rescoped;
  return {
    ...rescoped,
    tabs: rescoped.tabs.map((tab) => {
      if (!group.members.includes(tab.id)) return tab;
      const state = memberState(tab);
      return sameValue(state, tab.state) ? tab : { ...tab, state };
    }),
  };
}

/**
 * Removes every group whose last member has left. A group exists to keep members moving
 * together; an empty one is noise a reload would only bring back as noise. A no-op (same
 * reference) when no group is empty.
 */
export function pruneEmptyLinkGroups<S, G>(session: Session<S, G>): Session<S, G> {
  if (!session.linkGroups.some((group) => group.members.length === 0)) return session;
  return { ...session, linkGroups: session.linkGroups.filter((group) => group.members.length > 0) };
}
