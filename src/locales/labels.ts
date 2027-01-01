/**
 * The words of the desk and the top bar. A program hands the provider the set of its interface's
 * language (`dotab/locales` holds five), or any part of one to change a word; what is left out is
 * English.
 */
export interface DotabLabels {
  /** The "+" at the end of a tab strip, and the menu it opens. */
  readonly newTab: string;
  readonly closeTab: string;
  /** The panel a tab shows in place of a surface that threw. */
  readonly tabFailed: string;
  readonly retry: string;
  /** Shown while a surface loaded on demand arrives. */
  readonly loading: string;
  readonly splitRight: string;
  readonly splitDown: string;
  readonly closeWindow: string;
  /** The window's drag handle. */
  readonly moveWindow: string;
  /** An empty window that has no launcher to show. */
  readonly emptyWindow: string;
  /** The five zones a dragged tab lights on a window. */
  readonly dropLeft: string;
  readonly dropRight: string;
  readonly dropTop: string;
  readonly dropBottom: string;
  readonly dropCentre: string;
  /** The control a tab joins, leaves, makes and renames link groups with. */
  readonly linkGroup: string;
  readonly noLinkGroup: string;
  readonly newLinkGroup: string;
  readonly renameLinkGroup: string;
  /** The first link of the page, for the keyboard. */
  readonly skipToContent: string;
  readonly toggleTheme: string;
  readonly toLightTheme: string;
  readonly toDarkTheme: string;
  /** The top bar's refresh button. */
  readonly refresh: string;
  readonly refreshing: string;
  readonly language: string;
}

/**
 * The desk's words added since its first set, apart from `DotabLabels` so that a program that maps
 * every key of that set (a dictionary of its own, checked to cover it) keeps compiling. A program
 * hands them to the provider with the others; any it leaves out are English.
 */
export interface DotabExtraLabels {
  /** The buttons at the ends of a strip whose tabs do not fit, which scroll it back and on. */
  readonly scrollTabsStart: string;
  readonly scrollTabsEnd: string;
  /** The button that lists every tab of a window; `{count}` is how many there are. */
  readonly tabList: string;
  /** A window as a screen reader and the menus name it; `{number}` counts the windows in the order they are laid out. */
  readonly windowName: string;
  /** A window's tab strip, for a screen reader; `{window}` is the window's name. */
  readonly tabsOf: string;
  /**
   * The menu of a tab (the pointer's other button, Shift+F10 or the Menu key) and its entries:
   * `{tab}` is the tab's name, `{window}` the name of another window to move it to.
   */
  readonly tabMenu: string;
  readonly moveTabTo: string;
  /** One place left or right along the tab's own strip, as a drag along it does. */
  readonly moveTabLeft: string;
  readonly moveTabRight: string;
  readonly splitTabRight: string;
  readonly splitTabDown: string;
  /**
   * The one split of a stacked desk, of a tab into a new window and of a window in two: below for
   * now, at the right once the desk is wide, so the words name no side.
   */
  readonly splitTab: string;
  readonly splitWindow: string;
  readonly closeOtherTabs: string;
  /**
   * The menu of a window, opened by its move control pressed without a drag, and its entries:
   * `{window}` is a window's name. Widen and narrow by a step, make taller and shorter by one.
   */
  readonly windowMenu: string;
  readonly swapWindowWith: string;
  readonly evenSplit: string;
  readonly widenWindow: string;
  readonly narrowWindow: string;
  readonly heightenWindow: string;
  readonly shortenWindow: string;
  /** The divider between two windows, for a screen reader; `{window}` is the window before it. */
  readonly resizeWindow: string;
  /**
   * The control that copies a tab's address (`DeskProps.tabAddress`): in a menu, on the tab itself
   * (`{tab}` is its name), and what is said once it was copied, or was not and is shown to be copied
   * by hand.
   */
  readonly copyAddress: string;
  readonly copyAddressOf: string;
  readonly addressCopied: string;
  readonly addressNotCopied: string;
  /** The field that then holds the address. */
  readonly address: string;
  /** The pen beside a link group's name (`{group}`), which opens the field that renames it. */
  readonly renameLinkGroupNamed: string;
  /** The link control where there is no tab to link, or one that cannot be. */
  readonly cannotLink: string;
  /** A launcher of a program's own entries (`LauncherOptions`) that has none to list. */
  readonly launcherEmpty: string;
  /**
   * The button that has every tab in view read again (`RefreshTabsButton`), and what is said once it
   * has: how many tabs were read, were left as they are since a person is typing in them, and could not be
   * read (`{count}` in each), or that no tab was in view.
   */
  readonly refreshTabs: string;
  readonly tabsRefreshed: string;
  readonly tabsHeld: string;
  readonly tabsFailed: string;
  readonly noTabsToRefresh: string;
  /** The grip at a floating window's corner, which moves and resizes it by the keyboard too, and how. */
  readonly floatGrip: string;
  readonly floatGripHint: string;
  /** The bottom bar's name for a screen reader, where the program gives none. */
  readonly bottomBar: string;
  /** The button that lists the groups of the bottom bar that do not fit, and that list; `{count}` is how many they are. */
  readonly moreGroups: string;
  /** What is read out for a figure of the bottom bar the program does not have. */
  readonly noValue: string;
  /** What is read out after a figure for its state: good, to be watched, bad, known but no longer current. */
  readonly stateOk: string;
  readonly stateWarn: string;
  readonly stateDanger: string;
  readonly stateMuted: string;
  /**
   * The names a new link group is given, one for each of the eight tints in order (Amber, Cyan,
   * Violet, Lime, Rose, Slate, Teal, Coral in English). A group keeps the name it was given when
   * the language changes, and a person may rename it.
   */
  readonly linkGroupNames: readonly string[];
}

/** Every word of the desk: the first set and those added since. */
export type DotabAllLabels = DotabLabels & DotabExtraLabels;

/**
 * A word with its blanks filled: each `{name}` of `template` by the value of that name
 * (`formatLabel('All {count} tabs', { count: 16 })`). A name with no value is left as it stands.
 */
export function formatLabel(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{([a-z]+)\}/gi, (whole, name: string) => (Object.hasOwn(values, name) ? String(values[name]) : whole));
}

/**
 * English, the first set, which every other falls back to. Its words are those of `DotabLabels`
 * and no more, so a program that lists its keys (to check a dictionary of its own covers them)
 * finds the same keys as before; the words added since are `DEFAULT_EXTRA_LABELS`.
 */
export const DEFAULT_LABELS: DotabLabels = {
  newTab: 'New tab',
  closeTab: 'Close tab',
  tabFailed: 'This tab failed to render.',
  retry: 'Retry',
  loading: 'Loading…',
  splitRight: 'Split right',
  splitDown: 'Split down',
  closeWindow: 'Close window',
  moveWindow: 'Move window',
  emptyWindow: 'No tabs open in this window.',
  dropLeft: 'Split left',
  dropRight: 'Split right',
  dropTop: 'Split up',
  dropBottom: 'Split down',
  dropCentre: 'Move here',
  linkGroup: 'Link group',
  noLinkGroup: 'No link group',
  newLinkGroup: 'New group',
  renameLinkGroup: 'Rename group',
  skipToContent: 'Skip to content',
  toggleTheme: 'Toggle light or dark theme',
  toLightTheme: 'Switch to light theme',
  toDarkTheme: 'Switch to dark theme',
  refresh: 'Refresh everything',
  refreshing: 'Refreshing…',
  language: 'Language',
};

/** English, the words added since the first set (`DotabExtraLabels`), which the others fall back to. */
export const DEFAULT_EXTRA_LABELS: DotabExtraLabels = {
  scrollTabsStart: 'Scroll the tabs back',
  scrollTabsEnd: 'Scroll the tabs on',
  tabList: 'All {count} tabs of this window',
  windowName: 'Window {number}',
  tabsOf: 'Tabs of {window}',
  tabMenu: 'Menu of {tab}',
  moveTabTo: 'Move to {window}',
  moveTabLeft: 'Move left',
  moveTabRight: 'Move right',
  splitTabRight: 'Split to the right',
  splitTabDown: 'Split downwards',
  splitTab: 'Split into a new window',
  splitWindow: 'Split in two',
  closeOtherTabs: 'Close the other tabs',
  windowMenu: 'Menu of {window}',
  swapWindowWith: 'Trade places with {window}',
  evenSplit: 'Make both sides equal',
  widenWindow: 'Widen',
  narrowWindow: 'Narrow',
  heightenWindow: 'Make taller',
  shortenWindow: 'Make shorter',
  resizeWindow: 'Size of {window}',
  copyAddress: 'Copy address',
  copyAddressOf: 'Copy the address of {tab}',
  addressCopied: 'Address copied',
  addressNotCopied: 'The address could not be copied. Copy it here:',
  address: 'Address',
  renameLinkGroupNamed: 'Rename {group}',
  cannotLink: 'The tab in front cannot be linked',
  launcherEmpty: 'Nothing to open',
  refreshTabs: 'Refresh the tabs in view',
  tabsRefreshed: 'Tabs refreshed: {count}.',
  tabsHeld: 'Left as they are, being edited: {count}.',
  tabsFailed: 'Could not be refreshed: {count}.',
  noTabsToRefresh: 'No tab to refresh.',
  floatGrip: 'Place and size of the window',
  floatGripHint: 'Drag to resize. Arrow keys move, Shift and an arrow key resizes',
  bottomBar: 'Status bar',
  moreGroups: 'More groups: {count}',
  noValue: 'No value',
  stateOk: 'Good',
  stateWarn: 'Warning',
  stateDanger: 'Danger',
  stateMuted: 'Not current',
  linkGroupNames: ['Amber', 'Cyan', 'Violet', 'Lime', 'Rose', 'Slate', 'Teal', 'Coral'],
};
