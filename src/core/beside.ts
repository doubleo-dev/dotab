/**
 * An item opened beside its list: a press on an item of a list tab opens the item in a tab next to
 * the list, in a part of the list's own window split off for it, and the two tabs are linked. From
 * then on the list drives that tab: the next item pressed shows at its side and opens nothing new.
 *
 * ## The place follows the list's own window
 *
 * The longer side of the window decides (`besidePlace`): at the right of a window wider than tall,
 * below one taller than wide, and the wider the window the smaller the share the item takes. Under
 * the least step nothing opens beside. The size is the model's, the desk's plane times the
 * window's fractions (`besidePlaceIn`); the window drawn is a little less, by its half of the
 * dividers, so half of a plane of 2,400 pixels would miss its step of 1,200. On a stacked desk
 * (`stackTree`) every division is down, so there the window's height alone counts, as it is drawn,
 * and an item opens below.
 *
 * A division made at such a place goes on following the shape of its room (`kind: 'follow'`,
 * `SplitKind`): the desk turns it (`turnSplits`) where the window it divides, screen and all, has
 * become longer the other way, and not otherwise, whether or not the desk was stacked when it was
 * made. A place of a program's own keeps its direction unless it says the same, and so does the
 * right half taken with no place at all.
 *
 * Steps of a program's own reach down to a narrow screen.
 *
 * ## The link is marked as made, not chosen
 *
 * A link made here is an ordinary link group with an id of its own kind, `beside-N` (a group a
 * person makes is `lg-N`), and the name of its list. The mark is in the id alone, so the session
 * gains no field and a build that knows nothing of this module reads it as it is. A list closed
 * and opened again finds the link of its name that still holds an item's tab and joins it
 * (`standingBesideLink`); a link a person made, or gave another name, is theirs and is left alone.
 * One renamed keeps its id, so its window still counts as a side other lists may share (below).
 *
 * ## A list with several kinds of item
 *
 * A list may open its items in more than one type of tab (an order, and its invoice). It names the
 * types of the others with each press (`alongside`), and where one of them stands at the list's side
 * already, an item of another kind opens there, in that window, and joins the link: the list's
 * window is not split a second time.
 *
 * ## A desk whose lists share one side
 *
 * Each list splits its own window unless the program names, with each press, the types of the tabs
 * in which the lists of the desk open their items (`shareWith`). Where an item of another list
 * stands beside that list already, an item of this one then opens in the same window, under a link
 * of this list's own: the desk keeps the division it has, and each list drives its own tab there.
 *
 * Which press counts, whether a person wants items beside at all, what a list is called and what a
 * link holds are the program's own: they come in as arguments.
 *
 * Plain TypeScript with no dependency (no React, no DOM), tested directly under `node --test`.
 */

import { createLinkGroupWithTab, driveLinkGroup, linkGroupOf, setTabLinkGroup } from './linkGroups.ts';
import { LINK_GROUP_PALETTE, paletteSlot } from './palette.ts';
import {
  findTab,
  focusTab,
  openTab,
  renameTab,
  resizeWindow,
  splitWindowWithTab,
  type LinkGroup,
  type Session,
  type TabTypeLookup,
} from './session.ts';
import { stackTree } from './collapse.ts';
import { layoutWindowTree, listWindows, parentSplit, windowHoldingTab, type SplitDirection, type SplitKind } from './windowTree.ts';

/** One step of the room a list's window has: from `from` pixels on its longer side, an item beside the list takes `share` of it. */
export interface BesideStep {
  readonly from: number;
  readonly share: number;
}

/**
 * The steps unless a program gives its own: a half from 1,200 pixels, a third from 1,800, a quarter
 * from 2,400, and nothing beside a list under 1,200.
 */
export const BESIDE_STEPS: readonly BesideStep[] = [
  { from: 2400, share: 1 / 4 },
  { from: 1800, share: 1 / 3 },
  { from: 1200, share: 1 / 2 },
];

/** Where an item opens beside its list: at its right (`'row'`) or below it (`'column'`), and the share of the list's window it takes. */
export interface BesidePlace {
  readonly direction: SplitDirection;
  readonly share: number;
  /**
   * Whether the division keeps `direction` whatever becomes of the window (`'held'`, the default),
   * or follows the shape of its room as the desk changes its size (`'follow'`, which the places
   * computed here say; `SplitKind`).
   */
  readonly kind?: SplitKind;
}

/**
 * Where an item opens beside a list whose window is `width` by `height` pixels: at the right of a
 * window wider than tall (or square), below one taller than wide, with the share of the highest
 * step that side reaches; `null` when it reaches none. The size is the model's (`besidePlaceIn`
 * takes it from the session), rounded to a whole pixel, since a third of 3,600 computes as a little
 * less than 1,200.
 */
export function besidePlace(width: number, height: number, steps: readonly BesideStep[] = BESIDE_STEPS): BesidePlace | null {
  const across = width >= height;
  const room = Math.round(across ? width : height);
  let reached: BesideStep | null = null;
  for (const step of steps) if (room >= step.from && (reached === null || step.from > reached.from)) reached = step;
  return reached === null ? null : { direction: across ? 'row' : 'column', share: reached.share, kind: 'follow' };
}

/**
 * `besidePlace` for the window holding `tabId`, on a desk whose plane is `plane` pixels: the size
 * is the plane's times the window's fractions. `null` for a tab no window holds. With `stacked`, for
 * a desk that draws every division down, the item goes below the list, by the steps the height of
 * the list's window reaches as that desk draws it: the side the division would halve. The place is
 * still `'row'`, which that desk draws down and a wide one side by side.
 */
export function besidePlaceIn(
  session: Session,
  tabId: string,
  plane: { readonly width: number; readonly height: number },
  steps: readonly BesideStep[] = BESIDE_STEPS,
  stacked = false,
): BesidePlace | null {
  const holder = windowHoldingTab(session.tree, tabId);
  const { windows } = layoutWindowTree(stacked ? stackTree(session.tree) : session.tree);
  const slot = holder === null ? undefined : windows.find((candidate) => candidate.id === holder.id);
  if (slot === undefined) return null;
  // Stacked, the height stands for the width the division will halve on a wide desk.
  if (stacked) return besidePlace(plane.height * slot.rect.height, 0, steps);
  return besidePlace(plane.width * slot.rect.width, plane.height * slot.rect.height, steps);
}

const BESIDE_ID = /^beside-(\d{1,9})$/;

/** Whether a link group was made for an item opened beside its list (its id is `beside-N`), not by a person. */
export function isBesideLinkGroup(group: Pick<LinkGroup, 'id'>): boolean {
  return BESIDE_ID.test(group.id);
}

/** Whether `held` is `name`, or `name` numbered as a second link of that name is ("Orders 2"). */
function isNameOrNumbered(held: string, name: string): boolean {
  return held === name || (held.startsWith(`${name} `) && /^\d+$/.test(held.slice(name.length + 1)));
}

/** The members of `group` of type `typeId`, but `tabId` itself, in the group's order. */
function itemsOf(session: Session, group: LinkGroup, typeId: string, tabId: string | null): readonly string[] {
  return group.members.filter((id) => id !== tabId && findTab(session, id)?.typeId === typeId);
}

/** Whether a tab is the one its window shows. */
function isInFront(session: Session, tabId: string): boolean {
  return windowHoldingTab(session.tree, tabId)?.activeTabId === tabId;
}

/**
 * The window an item opens in where one stands at the list's side already, so that nothing splits:
 * one in which the list's link over the item's scope has a tab of another kind of its items
 * (`alongside`), else one in which a link made here for another list has a tab of a type in
 * `shareWith`, the links taken from the one made last. Of several, that of a tab in front in its
 * window, else that of the first. `null` for none, and a tab in the list's own window is none.
 */
function sideOf(session: Session, args: Pick<ListItemArgs, 'tabId' | 'scope' | 'alongside' | 'shareWith'>): string | null {
  const own = windowHoldingTab(session.tree, args.tabId)?.id;
  const link = linkGroupOf(session, args.tabId);
  const windowWith = (groups: readonly LinkGroup[], typeIds: readonly string[] = []): string | null => {
    const tabs = groups.flatMap((group) => group.members).filter((id) => {
      const typeId = findTab(session, id)?.typeId;
      return typeId !== undefined && typeIds.includes(typeId) && windowHoldingTab(session.tree, id)?.id !== own;
    });
    const chosen = tabs.find((id) => isInFront(session, id)) ?? tabs[0];
    return chosen === undefined ? null : windowHoldingTab(session.tree, chosen)?.id ?? null;
  };
  const others = session.linkGroups.filter((group) => group.id !== link?.id && isBesideLinkGroup(group)).reverse();
  return windowWith(link !== null && link.scope === (args.scope ?? null) ? [link] : [], args.alongside) ?? windowWith(others, args.shareWith);
}

/**
 * The link made beside the list called `name` that still holds a tab of the items' type: what the
 * list, closed and opened again, joins instead of making a second. It is marked as such
 * (`isBesideLinkGroup`), over the same `scope`, and has the list's name, numbered or not. Of
 * several, one whose item is in front in its window, else the one made last; `null` for none. Where
 * no link holds a tab of that type, one that holds a tab of an `alongside` type, chosen the same way
 * (`pressListItem` joins such a one only where the item then opens beside the list).
 *
 * The name is all that tells one list's link from another's: it belongs to one list, not to a type
 * of list, and is not another's with a number after it. Lists that share a name share a link.
 */
export function standingBesideLink<S, G>(
  session: Session<S, G>,
  args: { readonly name: string; readonly scope?: string | null; readonly typeId: string; readonly alongside?: readonly string[] },
): LinkGroup<G> | null {
  const scope = args.scope ?? null;
  const name = args.name.trim();
  if (name === '') return null;
  const holding = (typeIds: readonly string[]): LinkGroup<G> | null => {
    let found: LinkGroup<G> | null = null;
    let foundInFront = false;
    for (const group of session.linkGroups) {
      if (group.scope !== scope || !isBesideLinkGroup(group) || !isNameOrNumbered(group.name, name)) continue;
      const items = typeIds.flatMap((typeId) => itemsOf(session, group, typeId, null));
      const inFront = items.some((id) => isInFront(session, id));
      if (items.length === 0 || (foundInFront && !inFront)) continue;
      found = group;
      foundInFront = inFront;
    }
    return found;
  };
  return holding([args.typeId]) ?? holding(args.alongside ?? []);
}

/** An item of a list, as the operations of this module take it: the list, the item's tab, and the link of the two. */
export interface ListItemArgs<S = unknown, G = unknown> {
  /** The list's tab. */
  readonly tabId: string;
  /**
   * The type of the tab the item opens in: a `multiInstance` one. The one tab of a single-instance
   * type, open already, comes forward where it is, which may be over the list itself; and opened
   * as a tab while another list's link holds it, it goes on showing what that link holds.
   */
  readonly typeId: string;
  /**
   * The types of the tabs this list's other kinds of item open in; none unless given. Where the
   * list's link has a tab of one of them in another window than the list's, the item opens in that
   * window, needing no room of its own. The item's own type, and one no tab has, count for nothing.
   */
  readonly alongside?: readonly string[];
  /**
   * The types of the tabs in which the lists of this desk open their items: this list's own and
   * other lists'. Where a link made here for another list (`isBesideLinkGroup`) has a tab of one of
   * them in another window than this list's, an item that would otherwise split the list's window
   * opens in that window instead, needing no room of its own, so the desk keeps the division it
   * has. Name the types of items only: a list is in its link too, so with a list's own type here the
   * window of that list counts as a side, and an item may open over it. None unless given: the list
   * then splits its own window whatever stands beside it.
   */
  readonly shareWith?: readonly string[];
  /** What a new tab of the item starts with; its type's `initialState` when left out. */
  readonly state?: S;
  /**
   * A title for the item's tab. A tab that shows the item because the link drives it takes it too;
   * left out, such a tab keeps the title it has, and its type names it by what it shows.
   */
  readonly title?: string | null;
  /**
   * What the link of the list and the item is over, or `null` (the default) for nothing in
   * particular. A list linked over something else is not linked to its items: it leaves that link
   * when an item opens beside it.
   */
  readonly scope?: string | null;
  /**
   * What the link holds once the item is pressed, from what it `held` (`null` for a new link). Every
   * member follows it, so the item's tab shows the item by it. `open` says whether the link has a
   * tab of the items' type already, which a call that names no item may want to leave as it is.
   */
  readonly shared: (held: G | null, open: boolean) => G;
  /**
   * The list's name, which a link made for it takes ("Orders", numbered where another link has the
   * name already) and is found again by. Left out, or `null`, the link is named from the palette as
   * one a person makes, and is not found again.
   */
  readonly name?: string | null;
  /** The palette's names in the interface's language, for a link without a list's name; see `CreateLinkGroupArgs`. */
  readonly names?: readonly string[];
  /**
   * The program's own palette, a name for each tint (`linkGroupNamesFor` makes it from the settings):
   * a link with a list's name takes one of its tints, one without takes its name from it too; see
   * `CreateLinkGroupArgs`. The desk's own actions give that of its settings.
   */
  readonly palette?: readonly string[];
}

/** The tabs `items` with the title given for the item they show; as they are when none is given. */
function titled<S, G>(session: Session<S, G>, items: readonly string[], title: string | null | undefined): Session<S, G> {
  return title === undefined ? session : items.reduce((next, tabId) => renameTab(next, { tabId, title }), session);
}

/** What `openLinkedBeside` takes: the item, and where it opens. */
export interface OpenLinkedBesideArgs<S = unknown, G = unknown> extends ListItemArgs<S, G> {
  /** The side and the share of the list's window; the right half, which then keeps its direction, unless given. Unused where the item opens in a window that stands at its side already (`alongside`, `shareWith`). */
  readonly place?: BesidePlace | null;
}

/**
 * A new link holding the list's tab alone, marked as made here (`beside-N`), with the list's name
 * and the last tint the fewest links hold: the last, since a link a person makes takes the first
 * free one.
 */
function createBesideLink<S, G>(session: Session<S, G>, args: ListItemArgs<S, G>, scope: string | null, name: string): Session<S, G> {
  // Minted before the tab leaves its group, as every group's id is: one it empties by leaving
  // cannot hand its id, and the transient state kept under it, to the link that replaces it.
  const number = 1 + session.linkGroups.reduce((most, group) => Math.max(most, Number(BESIDE_ID.exec(group.id)?.[1] ?? 0)), 0);
  const left = setTabLinkGroup(session, { tabId: args.tabId, groupId: null });
  const palette = args.palette !== undefined && args.palette.length > 0 ? args.palette : LINK_GROUP_PALETTE;
  const holders = palette.map(() => 0);
  for (const group of left.linkGroups) holders[paletteSlot(group.paletteIndex, palette.length)]! += 1;
  const taken = new Set(left.linkGroups.map((group) => group.name));
  let free = name;
  for (let round = 2; taken.has(free); round += 1) free = `${name} ${round}`;
  const link: LinkGroup<G> = {
    id: `beside-${number}`,
    name: free,
    paletteIndex: holders.lastIndexOf(Math.min(...holders)),
    scope,
    members: [args.tabId],
    shared: args.shared(null, false),
  };
  return { ...left, linkGroups: [...left.linkGroups, link] };
}

/**
 * Opens an item beside its list, the two linked, in one step. The list's window splits at `place`
 * with the item's tab alone in the new part, focused, and the link of the two holds what `shared`
 * answers.
 *
 * A list whose link has a tab of that type already splits nothing: that tab (the first of several)
 * comes forward, driven. A list whose link has none, but a tab of an `alongside` type in another
 * window, splits nothing either: the item's tab opens in that window, in front and focused, and
 * joins the link. Where there is no such window, but one in which a link made here for another list
 * has a tab of a `shareWith` type, the item's tab opens there in the same way, in the link of its
 * own list. In each case a list whose link has no tab of the item's type keeps that link, its name
 * and its tint; a list in no link over `scope` is given a new one. A single-instance type that is
 * open elsewhere is not opened twice: its tab comes forward where it is, over the list when the two
 * share a window, and joins the list's link, leaving any other. A list that is not open and an
 * unregistered type are no-ops (same reference).
 */
export function openLinkedBeside<S, G>(session: Session<S, G>, args: OpenLinkedBesideArgs<S, G>, types: TabTypeLookup): Session<S, G> {
  const { tabId, typeId } = args;
  const scope = args.scope ?? null;
  const holder = windowHoldingTab(session.tree, tabId);
  if (holder === null || findTab(session, tabId) === null) return session;

  const current = linkGroupOf(session, tabId);
  const link = current !== null && current.scope === scope ? current : null;
  const items = link === null ? [] : itemsOf(session, link, typeId, tabId);
  if (link !== null && items.length > 0) {
    const driven = driveLinkGroup(session, { tabId, shared: args.shared(link.shared, true) });
    return focusTab(titled(driven, items, args.title), { tabId: items[0]! });
  }

  const name = args.name?.trim() ?? '';
  let linked: Session<S, G>;
  if (link !== null) linked = driveLinkGroup(session, { tabId, shared: args.shared(link.shared, false) });
  else if (name !== '') linked = createBesideLink(session, args, scope, name);
  else linked = createLinkGroupWithTab(session, { tabId, scope, shared: args.shared(null, false), names: args.names, palette: args.palette });

  const side = sideOf(session, args);
  let next = side !== null
    ? openTab(linked, { typeId, windowId: side, state: args.state, title: args.title }, types)
    : splitWindowWithTab(
      linked,
      { windowId: holder.id, direction: args.place?.direction ?? 'row', kind: args.place?.kind, typeId, state: args.state, title: args.title },
      types,
    );
  const item = next.focusedTabId;
  if (next === linked || item === null || item === tabId) return session;
  const split = parentSplit(next.tree, holder.id);
  if (args.place && split !== null && listWindows(next.tree).length > listWindows(session.tree).length) {
    next = resizeWindow(next, { splitId: split.split.id, ratio: 1 - args.place.share });
  }
  return setTabLinkGroup(titled(next, [item], args.title), { tabId: item, groupId: linkGroupOf(next, tabId)!.id });
}

/** What `pressListItem` takes: the item, and what the desk and the person say of the press. */
export interface PressListItemArgs<S = unknown, G = unknown> extends ListItemArgs<S, G> {
  /** Where the item would open beside the list (`besidePlaceIn`); `null` when there is no room for it. */
  readonly place: BesidePlace | null;
  /** Whether items open beside this list at all; `true` unless given. A list already linked to an item's tab drives it either way. */
  readonly beside?: boolean;
  /** Whether the desk shows one strip in place of its windows: nothing then stands beside anything. */
  readonly collapsed?: boolean;
}

/**
 * What a press on an item did, or left to do:
 *
 * - `'drive'`: the list's link has a tab of the item's type in front in its window; it shows the
 *   item, and the focus stays where it was.
 * - `'forward'`: that tab was behind another, or the desk is collapsed: it shows the item, and is
 *   brought forward and focused.
 * - `'join'`: the list, in no link, joined the one made beside it before; its tab, in front, shows
 *   the item, and the list has the focus.
 * - `'beside'`: the item opened beside the list, linked to it (`openLinkedBeside`): in a new part
 *   of the list's window, or in the window where another kind of the list's items stands, or
 *   another list's item (`shareWith`).
 * - `'tab'`: none of these. The session is as it was, for the program to open the item as a tab.
 */
export type ListPressOutcome = 'drive' | 'forward' | 'join' | 'beside' | 'tab';

/** The answer of `pressListItem`. */
export interface ListPress<S = unknown, G = unknown> {
  readonly how: ListPressOutcome;
  readonly session: Session<S, G>;
  /** What the link now holds, when a tab that was open shows the item (`'drive'`, `'forward'`, `'join'`); else `null`. */
  readonly shared: G | null;
}

/**
 * A press on an item of a list: the one rule for it. A list linked to a tab of the item's type
 * drives that tab, whoever made the link; a list in no link joins the one made beside it before
 * (`standingBesideLink`); else the item opens beside the list where there is room, or where another
 * kind of the list's items (`alongside`) stands at its side already, or another list's item does
 * (`shareWith`), which needs none. It answers what it did beside the session, and leaves `'tab'` to
 * the program, which knows whether the item is open in a tab already; `openListItem` is this rule
 * for a program that does not mind.
 */
export function pressListItem<S, G>(session: Session<S, G>, args: PressListItemArgs<S, G>, types: TabTypeLookup): ListPress<S, G> {
  const { tabId, typeId } = args;
  const scope = args.scope ?? null;
  const beside = args.beside !== false;
  const collapsed = args.collapsed === true;
  const none: ListPress<S, G> = { how: 'tab', session, shared: null };
  if (findTab(session, tabId) === null) return none;

  const current = linkGroupOf(session, tabId);
  const standing = beside && current === null ? standingBesideLink(session, { name: args.name ?? '', scope, typeId, alongside: args.alongside }) : null;
  const link = current ?? standing;
  const items = link !== null && link.scope === scope ? itemsOf(session, link, typeId, tabId) : [];
  const joined = standing === null ? session : setTabLinkGroup(session, { tabId, groupId: standing.id });
  if (link !== null && items.length > 0) {
    const shared = args.shared(link.shared, true);
    const driven = titled(driveLinkGroup(joined, { tabId, shared }), items, args.title);
    const front = items.find((id) => isInFront(session, id));
    if (front === undefined || collapsed) return { how: 'forward', session: focusTab(driven, { tabId: front ?? items[0]! }), shared };
    if (standing !== null) return { how: 'join', session: focusTab(driven, { tabId }), shared };
    return { how: 'drive', session: driven, shared };
  }

  if (!beside || collapsed || (args.place === null && sideOf(joined, args) === null)) return none;
  const opened = openLinkedBeside(joined, args, types);
  return opened === joined ? none : { how: 'beside', session: opened, shared: null };
}

/** What `openListItem` takes: a press as `pressListItem` takes it, with the desk's size in place of the item's place. */
export interface OpenListItemArgs<S = unknown, G = unknown> extends Omit<PressListItemArgs<S, G>, 'place'> {
  /** The desk's plane in pixels, from which the list's own window is sized. */
  readonly plane: { readonly width: number; readonly height: number };
  /** The steps of the room; `BESIDE_STEPS` unless given. */
  readonly steps?: readonly BesideStep[];
  /** Whether the desk draws every division down (`besidePlaceIn`): the item then opens below the list. */
  readonly stacked?: boolean;
}

/**
 * Opens an item of a list: at the list's side, linked to it, where `pressListItem` has it so, and
 * otherwise as a tab in the list's own window, as `openTab` opens one: a new tab at each press, or
 * the one tab of a single-instance type, brought forward. A list that is not open is a no-op (same
 * reference).
 */
export function openListItem<S, G>(session: Session<S, G>, args: OpenListItemArgs<S, G>, types: TabTypeLookup): Session<S, G> {
  const holder = windowHoldingTab(session.tree, args.tabId);
  if (holder === null) return session;
  const press = pressListItem(session, { ...args, place: besidePlaceIn(session, args.tabId, args.plane, args.steps, args.stacked) }, types);
  if (press.how !== 'tab') return press.session;
  return openTab(session, { typeId: args.typeId, windowId: holder.id, state: args.state, title: args.title }, types);
}
