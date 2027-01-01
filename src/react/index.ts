/**
 * The desk for React: the provider that holds a program's one session, the desk that draws it,
 * the bars and the frame around it, and the hooks a tab's surface reads its own tab through.
 */

export { DotabProvider } from './DotabProvider.tsx';
export type { DotabProviderProps } from './DotabProvider.tsx';
export { useDotabSession } from './useDotabSession.ts';
export type { DotabActions, DotabHandle, Update, UseDotabSessionOptions } from './useDotabSession.ts';
export { dragTypes, useDotab, useDotabEnvironment, useDotabLabels, useDotabSettings, useTopics } from './context.tsx';
export type { DotabEnvironment } from './context.tsx';

export { Desk, NARROW_HEADING } from './Desk.tsx';
export type { DeskProps, HeadingLinkControl } from './Desk.tsx';

export {
  REFRESH_TOPIC,
  tabRefreshTopic,
  useAnnounce,
  useLinkedState,
  useRefresh,
  useTab,
  useTabOptional,
  useTabVisible,
  useTopicVersion,
} from './tab.tsx';
export type { TabHandle } from './tab.tsx';
export { LinkGroupControl, TabLinkGroupControl } from './LinkGroupControl.tsx';
export type { LinkGroupControlProps, TabLinkGroupControlProps } from './LinkGroupControl.tsx';

export {
  AppFrame,
  Brand,
  LocaleSwitch,
  RefreshButton,
  RefreshTabsButton,
  ThemeToggle,
  TopBar,
  TopBarButton,
  TopBarIdentity,
  TopBarItem,
  TopBarSelect,
} from './TopBar.tsx';
export type { AppFrameProps, BrandProps, LocaleSwitchProps, RefreshTabsButtonProps, TopBarProps, TopBarSelectProps } from './TopBar.tsx';
export { BottomBar, BottomBarGroup, BottomBarItem } from './BottomBar.tsx';
export type { BottomBarGroupProps, BottomBarItemProps, BottomBarProps, BottomBarState } from './BottomBar.tsx';
export { useTheme } from './theme.ts';
export { THEME_STORAGE_KEY, applyTheme, currentTheme, readStoredTheme, storeTheme, toggleTheme } from '../theme.ts';
export type { Theme, ThemeOptions } from '../theme.ts';
export { applySettings } from '../settings.ts';
export { COLLAPSE_MEDIA_QUERY, STACK_MEDIA_QUERY, useViewportCollapsed } from './useViewportCollapsed.ts';

export { defineTabType, drawableLauncherEntries, launcherEntryGroups, launcherGroups, launcherShortcuts, paletteSlot, tabElementIds, tabGlyph, tabNameOf } from './types.ts';
export type { LauncherCategory, LauncherEntry, LauncherEntryGroup, LauncherGroup, LauncherOptions, LauncherShortcuts, TabTypeDefinition } from './types.ts';

export { FloatingWindow } from './FloatingWindow.tsx';
export type { FloatingWindowProps } from './FloatingWindow.tsx';
export { floatWindow } from '../floating.ts';
export type { FloatWindowHandle, FloatWindowOptions } from '../floating.ts';

/* The parts the desk is composed of, for a program that composes one of its own. */
export { DeskMenu } from './DeskMenu.tsx';
export type { DeskMenuItem, DeskMenuProps } from './DeskMenu.tsx';
export { DeskWindow } from './DeskWindow.tsx';
export type { DeskWindowProps } from './DeskWindow.tsx';
export { TabStrip, readTabDrag, tabDragPayload } from './TabStrip.tsx';
export type { TabStripProps } from './TabStrip.tsx';
export { OwnSelect } from './OwnSelect.tsx';
export { TabLauncher } from './TabLauncher.tsx';
export type { TabLauncherProps } from './TabLauncher.tsx';
export { WindowPlane, planeRectStyle } from './WindowPlane.tsx';
export type { WindowPlaneProps } from './WindowPlane.tsx';
export { TabBodyLayer } from './TabBodyLayer.tsx';
export type { TabBodyLayerProps } from './TabBodyLayer.tsx';
export { TabErrorBoundary } from './TabErrorBoundary.tsx';
export type { TabErrorBoundaryProps } from './TabErrorBoundary.tsx';
export { TabProvider, TabVisibleProvider } from './tab.tsx';
export { createLinkedStore } from './linkedStore.ts';
export type { LinkedStore } from './linkedStore.ts';
