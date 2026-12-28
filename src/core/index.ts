/**
 * The model of a desk of windows and tabs, with no dependency: no React and no DOM. Everything
 * here is plain data and pure functions, so a program can test its own desk logic under
 * `node --test` and drive the model from any rendering layer.
 */

export {
  addTabToWindow,
  closeWindow as closeTreeWindow,
  createInitialWindowTree,
  enclosingSplit,
  findWindow,
  layoutWindowTree,
  listWindows,
  mapWindows,
  moveTabBetweenWindows,
  parentSplit,
  removeTabFromWindow,
  reorderTabInWindow,
  repairNodeIds,
  resizeSplit,
  retainLaidOutWindows,
  setActiveTab,
  siblingOf,
  adoptEarlierSplits,
  followShape,
  followsShape,
  TURN_MARGIN,
  splitWindow as splitTreeWindow,
  swapWindows as swapTreeWindows,
  windowHoldingTab,
} from './windowTree.ts';
export type {
  LayoutRect,
  SplitDirection,
  SplitAround,
  SplitKind,
  SplitPlacement,
  SplitSlot,
  WindowLayout,
  WindowLeaf,
  WindowNode,
  WindowSlot,
  WindowSplit,
} from './windowTree.ts';

export {
  SESSION_VERSION,
  closeOtherTabs,
  closeTab,
  closeWindow,
  createDefaultSession,
  findTab,
  focusTab,
  lookupTabTypes,
  mapTabStates,
  moveTab,
  moveTabIntoSplit,
  openTab,
  renameTab,
  repairDuplicateTabIds,
  repairSession,
  resizeWindow,
  setTabState,
  splitWindowEmpty,
  splitWindowWithTab,
  turnSplits,
  swapWindows,
  updateTabState,
} from './session.ts';
export type {
  LinkGroup,
  MoveTabArgs,
  MoveTabIntoSplitArgs,
  OpenTabArgs,
  Session,
  SplitWindowWithTabArgs,
  TabRecord,
  TabTypeLookup,
  TabTypeRule,
} from './session.ts';

export {
  canJoinLinkGroup,
  createLinkGroupWithTab,
  driveLinkGroup,
  linkGroupOf,
  pruneEmptyLinkGroups,
  renameLinkGroup,
  rescopeLinkGroup,
  setTabLinkGroup,
  updateLinkGroup,
} from './linkGroups.ts';
export type { CreateLinkGroupArgs, RescopeLinkGroupArgs } from './linkGroups.ts';

export {
  BESIDE_STEPS,
  besidePlace,
  besidePlaceIn,
  isBesideLinkGroup,
  openLinkedBeside,
  openListItem,
  pressListItem,
  standingBesideLink,
} from './beside.ts';
export type {
  BesidePlace,
  BesideStep,
  ListItemArgs,
  ListPress,
  ListPressOutcome,
  OpenLinkedBesideArgs,
  OpenListItemArgs,
  PressListItemArgs,
} from './beside.ts';

export { LINK_GROUP_PALETTE, allocatePaletteName, paletteSlot } from './palette.ts';
export type { PaletteName } from './palette.ts';

export { DEFAULT_SETTINGS, linkGroupNamesFor, readSettings, settingsProperties } from './settings.ts';
export type {
  AccentColours,
  AccentInFile,
  DotabSettings,
  DotabSettingsFile,
  LinkColourInFile,
  LinkGroupColours,
  LinkGroupInFile,
  LinkGroupSetting,
  LinkSign,
  MovedColour,
  PerTheme,
  SettingsProblem,
} from './settings.ts';

export { contrast, formatColour, fromLch, layOver, parseColour, toLch } from './colour.ts';
export type { Colour, Lch } from './colour.ts';

export {
  COLLAPSED_WINDOW_ID,
  collapsedDropTarget,
  collapsedHomeWindowId,
  projectSession,
  sessionWindowId,
  stackTree,
} from './collapse.ts';
export type { RenderPlan } from './collapse.ts';

export { DROP_EDGE_FRACTION, dropZoneAt, offeredDropZone, splitForZone } from './dropZone.ts';
export type { DropZone } from './dropZone.ts';

export { createLocalStorageStore, createMemoryStore, decodeSession, encodeSession } from './persistence.ts';
export type { DecodeOptions, SessionStore, StorageLike } from './persistence.ts';

export { resolveOpenIntent } from './openIntent.ts';
export type { OpenIntent, OpenIntentOptions } from './openIntent.ts';

export { refreshTabs, tabsInView } from './refresh.ts';
export type { RefreshTab, RefreshTabsOptions, RefreshedTabs, TabRefreshResult } from './refresh.ts';

export { createTopicBus, pageTopics } from './topics.ts';
export type { TopicBus } from './topics.ts';

export { placeMenu } from './placement.ts';
export type { MenuPlacement, PlacementRect } from './placement.ts';

export { FLOAT_EDGES, FLOAT_MIN_SIZE, isFloatPlace, keepFloatInside, moveFloat, resizeFloat } from './floating.ts';
export type { FloatEdge, FloatPlace, FloatRect, FloatSize } from './floating.ts';

export { tabFullName, tabTitle } from './tabTitle.ts';
export type { TabTitle } from './tabTitle.ts';

export { sameValue } from './equality.ts';
export { typedLauncherEntry } from './typed.ts';
