import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { createLocalStorageStore, type DecodeOptions, type SessionStore } from '../core/persistence.ts';
import { pageTopics, type TopicBus } from '../core/topics.ts';
import { DEFAULT_EXTRA_LABELS, DEFAULT_LABELS, type DotabAllLabels } from '../locales/labels.ts';
import { DotabEnvironmentContext, DotabHandleContext, type DotabEnvironment } from './context.tsx';
import { createLinkedStore } from './linkedStore.ts';
import { useDotabSession, type DotabHandle, type UseDotabSessionOptions } from './useDotabSession.ts';

/** What the provider takes: the registry, where the session is kept, and the desk's words. */
export interface DotabProviderProps<S = unknown, G = unknown>
  extends Omit<UseDotabSessionOptions<S, G>, 'store'> {
  /**
   * The `localStorage` key the desk is kept under between visits (`'myapp.desk.v1'`). Give each
   * program its own, and put a version in it: a change of the state's shape that the old value
   * cannot be read into wants a new key.
   */
  readonly storageKey?: string;
  /** How a stored session is checked on load, with `storageKey`: guards for the program's own payloads. */
  readonly decode?: DecodeOptions<S, G>;
  /** A store of the program's own, in place of `storageKey`; `null` (or neither) keeps the desk in memory. */
  readonly store?: SessionStore<S, G> | null;
  /** The words of the desk in the interface's language; any left out are English. */
  readonly labels?: Partial<DotabAllLabels>;
  /**
   * A topic bus for this provider alone, in place of the page's (`pageTopics()`), which every
   * provider and everything outside one share. Handed one, only what is under this provider hears it.
   */
  readonly topics?: TopicBus;
  readonly children: ReactNode;
}

/** Lower-case letters and digits: a drag payload's type is lower-cased by the browser. */
function mintDragScope(): string {
  return Math.random().toString(36).slice(2, 10) || 'desk';
}

/**
 * Mounts the one session of a program and hands it to everything below: the desk, the top bar,
 * and any chrome of the program's own that opens or lists tabs. Mount it once, above the router
 * if there is one, so an open intent can open a tab while the desk itself is not on screen.
 */
export function DotabProvider<S = unknown, G = unknown>(props: DotabProviderProps<S, G>) {
  const { storageKey, decode, store: givenStore, labels, topics: givenTopics, children, ...sessionOptions } = props;

  // One store for the life of the provider: it is read once and then only written to.
  const [store] = useState<SessionStore<S, G> | null>(() => {
    if (givenStore !== undefined) return givenStore;
    return storageKey === undefined ? null : createLocalStorageStore<S, G>(storageKey, decode);
  });
  const handle = useDotabSession<S, G>({ ...sessionOptions, store });

  const [linked] = useState(createLinkedStore);
  const [dragScope] = useState(mintDragScope);
  const topics = givenTopics ?? pageTopics();

  // A link group that is gone leaves no transient state behind for a later group to find.
  const { linkGroups } = handle.session;
  useEffect(() => {
    linked.retain(new Set(linkGroups.map((group) => group.id)));
  }, [linked, linkGroups]);

  // The words are compared by value: a program that builds its label set inline hands a new
  // object on every render, and that alone must not re-render the whole desk.
  const words = JSON.stringify({ ...DEFAULT_LABELS, ...DEFAULT_EXTRA_LABELS, ...definedOnly(labels) });
  const environment = useMemo<DotabEnvironment>(
    () => ({ labels: JSON.parse(words) as DotabAllLabels, topics, linked, dragScope }),
    [words, topics, linked, dragScope],
  );

  return (
    <DotabHandleContext.Provider value={handle as unknown as DotabHandle}>
      <DotabEnvironmentContext.Provider value={environment}>{children}</DotabEnvironmentContext.Provider>
    </DotabHandleContext.Provider>
  );
}

/** A partial label set without the keys set to `undefined`, which would blank the English word. */
function definedOnly(labels: Partial<DotabAllLabels> | undefined): Partial<DotabAllLabels> {
  if (labels === undefined) return {};
  return Object.fromEntries(Object.entries(labels).filter(([, value]) => value !== undefined)) as Partial<DotabAllLabels>;
}
