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

/** English, the set every other falls back to. */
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
