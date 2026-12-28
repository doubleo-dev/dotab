/**
 * dotab for a page that is not a React program: the desk mounted into an element, with tab
 * surfaces drawn by the DOM, and the theme as plain functions. A page rendered on a server that
 * wants only the look needs none of this: the stylesheets alone give it the top bar and the
 * controls.
 */
export { mountDesk } from './mountDesk.tsx';
export type { MountDeskOptions, MountedDesk, PlainTabType, Surface, SurfaceContext } from './mountDesk.tsx';
export { THEME_STORAGE_KEY, applyTheme, currentTheme, readStoredTheme, storeTheme, toggleTheme } from '../theme.ts';
export type { Theme, ThemeOptions } from '../theme.ts';
export { applySettings } from '../settings.ts';
export { floatWindow } from '../floating.ts';
export type { FloatWindowHandle, FloatWindowOptions } from '../floating.ts';
export { isFloatPlace } from '../core/floating.ts';
export type { FloatPlace, FloatSize } from '../core/floating.ts';
export { linkGroupNamesFor, readSettings } from '../core/settings.ts';
export type { DotabSettings, DotabSettingsFile, MovedColour, SettingsProblem } from '../core/settings.ts';
export { BESIDE_STEPS, besidePlace, besidePlaceIn } from '../core/beside.ts';
export type { BesidePlace, BesideStep, OpenListItemArgs } from '../core/beside.ts';
export type { RefreshTab, RefreshedTabs, TabRefreshResult } from '../core/refresh.ts';
export { createLocalStorageStore, createMemoryStore } from '../core/persistence.ts';
export { pageTopics } from '../core/topics.ts';
export type { TopicBus } from '../core/topics.ts';
export { DEFAULT_EXTRA_LABELS, DEFAULT_LABELS, formatLabel } from '../locales/labels.ts';
export type { DotabAllLabels, DotabExtraLabels, DotabLabels } from '../locales/labels.ts';
export type { TabHandle } from '../react/tab.tsx';
export type { DotabActions } from '../react/useDotabSession.ts';
export type { LauncherCategory, LauncherEntry, LauncherOptions, LauncherShortcuts } from '../react/types.ts';
export type { HeadingLinkControl } from '../react/Desk.tsx';
export { COLLAPSE_MEDIA_QUERY, STACK_MEDIA_QUERY } from '../react/useViewportCollapsed.ts';
export { closeSelectList, ownSelect, ownSelects } from '../select.ts';
export type { OwnedSelect } from '../select.ts';
