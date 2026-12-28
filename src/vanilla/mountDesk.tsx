import { useLayoutEffect, useRef, type ComponentType, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

import type { DecodeOptions, SessionStore } from '../core/persistence.ts';
import { refreshTabs, tabsInView, type RefreshTab, type RefreshedTabs } from '../core/refresh.ts';
import type { Session, TabRecord } from '../core/session.ts';
import type { DotabSettingsFile } from '../core/settings.ts';
import { pageTopics, type TopicBus } from '../core/topics.ts';
import type { DotabAllLabels } from '../locales/labels.ts';
import { useDotab } from '../react/context.tsx';
import { Desk, type DeskProps, type HeadingLinkControl } from '../react/Desk.tsx';
import { DotabProvider } from '../react/DotabProvider.tsx';
import { RefreshTabsButton } from '../react/TopBar.tsx';
import { useTab, useTabVisible, type TabHandle } from '../react/tab.tsx';
import type { LauncherOptions, TabTypeDefinition } from '../react/types.ts';
import type { DotabActions, DotabHandle } from '../react/useDotabSession.ts';
import { useOutside } from '../react/useOutside.ts';
import { COLLAPSE_MEDIA_QUERY } from '../react/useViewportCollapsed.ts';

/** What a surface written without React is told of its tab. */
export interface SurfaceContext<S = unknown, G = unknown> {
  /** The tab's record, its link group and everything it may do: what `useTab` gives a React surface. */
  readonly tab: TabHandle<S, G>;
  /** Whether the tab is the one its window shows and the page itself is showing: a surface that polls rests otherwise. */
  readonly visible: boolean;
}

/** What `mount` may hand back to be told of changes and of its end. */
export interface Surface<S = unknown, G = unknown> {
  /** Called after `mount`, and again whenever the tab's record, its link group or its visibility changes. */
  update?(context: SurfaceContext<S, G>): void;
  /** Called once, when the tab closes or the desk is unmounted. */
  unmount?(): void;
}

/** A tab type whose surface is drawn with the DOM instead of a component. */
export interface PlainTabType<S = unknown, G = unknown> extends Omit<TabTypeDefinition<S>, 'component' | 'load'> {
  /**
   * Draws a tab's surface into `element`, which fills the tab's body. Called once per open tab:
   * the element is the tab's for as long as it is open, hidden or shown, in whichever window.
   * Answer a `Surface` to be told of changes, a function to be called at the end, or nothing.
   */
  mount(element: HTMLElement, context: SurfaceContext<S, G>): Surface<S, G> | (() => void) | void;
}

/**
 * What `mountDesk` takes: the tab types, where the session is kept, the words of the desk and what
 * its launcher offers.
 */
export interface MountDeskOptions<S = unknown, G = unknown> extends Pick<DeskProps, 'categories' | 'launcherShortcuts' | 'collapseQuery' | 'stackQuery' | 'narrowHeadings'> {
  readonly types: readonly PlainTabType<S, G>[];
  /** The `localStorage` key the desk is kept under between visits. */
  readonly storageKey?: string;
  /** How a stored session is checked on load, with `storageKey`. */
  readonly decode?: DecodeOptions<S, G>;
  /** A store of the program's own, in place of `storageKey`. */
  readonly store?: SessionStore<S, G> | null;
  /** The session to start from when the store holds none. */
  readonly initialSession?: () => Session<S, G> | null | undefined;
  /** The words of the desk in the page's language (`ko` of `dotab/locales`, say); any left out are English. */
  readonly labels?: Partial<DotabAllLabels>;
  /**
   * The program's settings, as the object parsed from its file (`dotab.config.json`): the theme's
   * colour, the link groups' names and colours, a tab's sign. See `DotabProviderProps.settings`.
   */
  readonly settings?: DotabSettingsFile;
  /** The interface's language, for the names of the settings; the document's `lang` unless given. */
  readonly locale?: string;
  /** Which types the launcher offers; see `DeskProps.offers`. */
  readonly offers?: (type: PlainTabType<S, G>) => boolean;
  /**
   * Draws the link-group control in each window's heading, for the tab in front of it, so a
   * surface need not give a row of its own to it: said for a tab, what it is over and what a new
   * group starts from, or `null` for a tab that is not linked. It joins, leaves, makes and renames
   * groups as `TabLinkGroupControl` does, new groups taking their names from `labels`, and every
   * change reaches `subscribe` as any other.
   */
  readonly linkControl?: (tab: TabRecord<S>) => HeadingLinkControl<G> | null | undefined;
  /** The address that opens a tab, for the button that copies it; see `DeskProps.tabAddress`. */
  readonly tabAddress?: (tab: TabRecord<S>) => string | null | undefined;
  /**
   * A launcher of the page's own entries in place of the tab types, on every window's "+" and in
   * an empty window: `onChoose(entry, { windowId })` is told which entry was chosen in which
   * window's launcher, and the page opens what it wants. See `DeskProps.launcher`.
   *
   * `entries()` is called while the desk renders: each time a "+" opens, and on every redraw while
   * a window is empty (once a redraw, whatever the number of empty windows). It must be pure and
   * cheap; a program that fetches its entries caches them on its own side.
   */
  readonly launcher?: LauncherOptions;
  /**
   * Has one tab read what it shows again; see `RefreshTab`. With it `MountedDesk.refreshTabsInView`
   * refreshes the tabs in view, and so does the button drawn in `outside.refresh`.
   */
  readonly refreshTab?: RefreshTab<S>;
  /** Called once a press of that button, for what the page shows outside the tabs. */
  readonly onRefresh?: () => void;
  /**
   * Elements of the page's own, outside the desk (on its bar, say), that parts of dotab are drawn in:
   * `link`, the link-group control, once in place of one in every heading (`DeskProps.outside`); `refresh`, the
   * button that refreshes the tabs in view.
   */
  readonly outside?: { readonly link?: Element | null; readonly refresh?: Element | null };
}

/** A desk drawn into a page that is not a React program. */
export interface MountedDesk<S = unknown, G = unknown> {
  /** Everything that changes the desk: `actions.openTab({ typeId: 'notes' })`. */
  readonly actions: DotabActions<S, G>;
  /** The page's topics, for surfaces that read again when another, or the page itself, announces a change. */
  readonly topics: TopicBus;
  getSession(): Session<S, G>;
  /** Called after every change of the session; returns the way to stop listening. */
  subscribe(listener: (session: Session<S, G>) => void): () => void;
  /** Has every tab in view read again, through `MountDeskOptions.refreshTab`, and says what became of each. */
  refreshTabsInView(): Promise<RefreshedTabs>;
  /** Takes the desk out of the page; every open surface is unmounted. The stored session stays. */
  unmount(): void;
}

function surfaceOf<S, G>(type: PlainTabType<S, G>): ComponentType {
  return function PlainSurface() {
    const tab = useTab<S, G>();
    const visible = useTabVisible();
    const element = useRef<HTMLDivElement>(null);
    const surface = useRef<Surface<S, G> | null>(null);

    useLayoutEffect(() => {
      if (element.current === null) return;
      const mounted = type.mount(element.current, { tab, visible });
      surface.current = typeof mounted === 'function' ? { unmount: mounted } : mounted ?? {};
      return () => {
        surface.current?.unmount?.();
        surface.current = null;
      };
      // Once per tab: the surface is told of later changes through `update`, below.
    }, []);

    useLayoutEffect(() => {
      surface.current?.update?.({ tab, visible });
    }, [tab, visible]);

    return <div ref={element} className="dotab-surface" />;
  };
}

function Bridge<S, G>({ report }: { readonly report: (handle: DotabHandle<S, G>) => void }) {
  const handle = useDotab<S, G>();
  useLayoutEffect(() => {
    report(handle);
  }, [handle, report]);
  return null;
}

/** A part of dotab drawn in an element of the page's own, while that element is in the document. */
function Outside({ element, children }: { readonly element: Element | null | undefined; readonly children: ReactNode }) {
  const host = useOutside(element);
  return host === null ? null : createPortal(children, host);
}

/**
 * Draws a desk into `container` for a program that is not written in React: its tab types draw
 * their surfaces with the DOM. The container must have a definite height, which the desk fills.
 * React itself still does the drawing underneath, so `react` and `react-dom` must be installed;
 * the program never touches them.
 */
export function mountDesk<S = unknown, G = unknown>(container: HTMLElement, options: MountDeskOptions<S, G>): MountedDesk<S, G> {
  const plain = new Map(options.types.map((type) => [type.id, type]));
  const types: readonly TabTypeDefinition[] = options.types.map(({ mount: _mount, ...definition }) => ({
    ...definition,
    component: surfaceOf(plain.get(definition.id)!),
  }));
  const topics = pageTopics();
  const listeners = new Set<(session: Session<S, G>) => void>();
  const held: { handle: DotabHandle<S, G> | null } = { handle: null };

  const report = (handle: DotabHandle<S, G>) => {
    const changed = held.handle !== null && held.handle.session !== handle.session;
    held.handle = handle;
    if (changed) for (const listener of [...listeners]) listener(handle.session);
  };
  const { offers } = options;

  const root = createRoot(container);
  flushSync(() => {
    root.render(
      <DotabProvider<S, G>
        types={types}
        storageKey={options.storageKey}
        decode={options.decode}
        store={options.store}
        initialSession={options.initialSession}
        labels={options.labels}
        settings={options.settings}
        locale={options.locale}
        topics={topics}
      >
        <Bridge<S, G> report={report} />
        <Desk
          categories={options.categories}
          launcherShortcuts={options.launcherShortcuts}
          collapseQuery={options.collapseQuery}
          stackQuery={options.stackQuery}
          narrowHeadings={options.narrowHeadings}
          outside={options.outside && { link: options.outside.link }}
          offers={offers ? (type) => offers(plain.get(type.id)!) : undefined}
          linkControl={options.linkControl as DeskProps['linkControl']}
          launcher={options.launcher}
          tabAddress={options.tabAddress as DeskProps['tabAddress']}
        />
        <Outside element={options.refreshTab && options.outside?.refresh}>
          <RefreshTabsButton<S> refreshTab={options.refreshTab} onRefresh={options.onRefresh} collapseQuery={options.collapseQuery} />
        </Outside>
      </DotabProvider>,
    );
  });
  const first = held.handle;
  if (first === null) throw new Error('dotab: the desk did not mount');

  return {
    actions: first.actions,
    topics,
    getSession: () => (held.handle ?? first).session,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refreshTabsInView() {
      const { refreshTab, collapseQuery = COLLAPSE_MEDIA_QUERY } = options;
      const collapsed = collapseQuery !== null && window.matchMedia(collapseQuery).matches;
      return refreshTabs(refreshTab ? tabsInView((held.handle ?? first).session, { collapsed }) : [], refreshTab ?? (() => {}));
    },
    unmount() {
      listeners.clear();
      root.unmount();
    },
  };
}
