import { createContext, useContext } from 'react';

import { DEFAULT_SETTINGS, type DotabSettings } from '../core/settings.ts';
import { pageTopics, type TopicBus } from '../core/topics.ts';
import { DEFAULT_EXTRA_LABELS, DEFAULT_LABELS, type DotabAllLabels } from '../locales/labels.ts';
import type { LinkedStore } from './linkedStore.ts';
import type { DotabHandle } from './useDotabSession.ts';

/** What a provider holds beside the session: its words, its buses and the scope of its drags. */
export interface DotabEnvironment {
  readonly labels: DotabAllLabels;
  readonly topics: TopicBus;
  readonly linked: LinkedStore;
  /**
   * Names this provider's drags. A tab or a window dragged out of one desk carries it in its
   * payload's type, so another desk on the page, or another program in the next browser window,
   * neither lights a drop zone for it nor takes it for one of its own.
   */
  readonly dragScope: string;
  /** The settings the program handed over, read; `null` when it handed none. */
  readonly settings: DotabSettings | null;
}

export const DotabHandleContext = createContext<DotabHandle | null>(null);
export const DotabEnvironmentContext = createContext<DotabEnvironment | null>(null);
/** Whether the desk around has narrow headings (`DeskProps.narrowHeadings`): a finger can then take an entry of its menus. */
export const NarrowHeadingsContext = createContext(false);

/**
 * The desk's handle: the session and every operation over it. For the program's own chrome (a
 * top bar button that opens a tab, a menu that lists the open ones). A tab's surface asks for
 * its own tab with `useTab` instead. Throws outside a `DotabProvider`.
 */
export function useDotab<S = unknown, G = unknown>(): DotabHandle<S, G> {
  const handle = useContext(DotabHandleContext);
  if (!handle) throw new Error('useDotab must be used inside a DotabProvider');
  return handle as unknown as DotabHandle<S, G>;
}

/** The provider's environment. Throws outside a `DotabProvider`. */
export function useDotabEnvironment(): DotabEnvironment {
  const environment = useContext(DotabEnvironmentContext);
  if (!environment) throw new Error('This component must be used inside a DotabProvider');
  return environment;
}

/**
 * The words in use: the provider's, or English outside one, so the plain building blocks (a top
 * bar, a theme toggle) work in a page that has no desk at all.
 */
export function useDotabLabels(): DotabAllLabels {
  return useContext(DotabEnvironmentContext)?.labels ?? ENGLISH;
}

/** The settings in force: the provider's, or dotab's own look without any and outside one. */
export function useDotabSettings(): DotabSettings {
  return useContext(DotabEnvironmentContext)?.settings ?? DEFAULT_SETTINGS;
}

/** Every English word, for a component drawn outside a provider. */
const ENGLISH: DotabAllLabels = { ...DEFAULT_LABELS, ...DEFAULT_EXTRA_LABELS };

/**
 * The topic bus in use: the provider's, which is the page's own unless the provider was handed
 * another, and the page's own outside a provider. A refresh button therefore reaches the desk's
 * tabs wherever on the page it is drawn, and works in a page that has no desk.
 */
export function useTopics(): TopicBus {
  return useContext(DotabEnvironmentContext)?.topics ?? pageTopics();
}

/** The drag payload types of a desk: a tab reordered or moved, and a whole window swapped. */
export function dragTypes(dragScope: string): { readonly tab: string; readonly window: string } {
  return { tab: `application/x-dotab-tab-${dragScope}`, window: `application/x-dotab-window-${dragScope}` };
}

/** The scope of a desk composed by hand, outside any provider. */
export const DEFAULT_DRAG_SCOPE = 'desk';
