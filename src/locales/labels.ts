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
  /**
   * The names a new link group is given, one for each of the eight tints in order (Amber, Cyan,
   * Violet, Lime, Rose, Slate, Teal, Coral in English). A group keeps the name it was given when
   * the language changes, and a person may rename it.
   */
  readonly linkGroupNames: readonly string[];
}

/** Every word of the desk: the first set and those added since. */
export type DotabAllLabels = DotabLabels & DotabExtraLabels;

/** English, the set every other falls back to. */
export const DEFAULT_LABELS: DotabAllLabels = {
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
  linkGroupNames: ['Amber', 'Cyan', 'Violet', 'Lime', 'Rose', 'Slate', 'Teal', 'Coral'],
};
