import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { createLocalStorageStore, type DecodeOptions, type SessionStore } from '../core/persistence.ts';
import { linkGroupNamesFor, readSettings, type DotabSettingsFile } from '../core/settings.ts';
import { pageTopics, type TopicBus } from '../core/topics.ts';
import { DEFAULT_EXTRA_LABELS, DEFAULT_LABELS, type DotabAllLabels } from '../locales/labels.ts';
import { applySettings } from '../settings.ts';
import { DotabEnvironmentContext, DotabHandleContext, type DotabEnvironment } from './context.tsx';
import { createLinkedStore } from './linkedStore.ts';
import { useDotabSession, type DotabHandle, type UseDotabSessionOptions } from './useDotabSession.ts';

/** What the provider takes: the registry, where the session is kept, and the desk's words. */
export interface DotabProviderProps<S = unknown, G = unknown>
  extends Omit<UseDotabSessionOptions<S, G>, 'store' | 'linkGroupPalette'> {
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
   * The program's settings, as the object parsed from its file (`dotab.config.json`): the theme's
   * colour, the names and colours new link groups are given, and whether a tab shows its group by
   * its own colour or by a dot. Compared by value, and another object may be handed in at any time.
   * What cannot be used is told once on the console, and dotab's own stands in its place; a colour
   * drawn lighter or darker than given is told as information (`readSettings`). The colours stand on the document element while the provider is mounted
   * (`applySettings`); without settings nothing is set there.
   */
  readonly settings?: DotabSettingsFile;
  /**
   * The interface's language (`ko`, `en-GB`), which picks a new link group's name where the settings
   * give one per language; the document's `lang` at that moment unless given.
   */
  readonly locale?: string;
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
  const { storageKey, decode, store: givenStore, labels, settings: givenSettings, locale, topics: givenTopics, children, ...sessionOptions } = props;

  // One store for the life of the provider: it is read once and then only written to.
  const [store] = useState<SessionStore<S, G> | null>(() => {
    if (givenStore !== undefined) return givenStore;
    return storageKey === undefined ? null : createLocalStorageStore<S, G>(storageKey, decode);
  });

  // The words are compared by value: a program that builds its label set inline hands a new
  // object on every render, and that alone must not re-render the whole desk. So are the settings.
  const words = JSON.stringify({ ...DEFAULT_LABELS, ...DEFAULT_EXTRA_LABELS, ...definedOnly(labels) });
  const settingsKey = valueKey(givenSettings);
  const ownNames = (JSON.parse(words) as DotabAllLabels).linkGroupNames;
  const read = useMemo(() => (givenSettings === undefined ? null : readSettings(givenSettings, ownNames)), [settingsKey, ownNames.join('\n')]);
  // The names bear on what is told alone: another language draws nothing anew.
  const settings = useMemo(() => read?.settings ?? null, [settingsKey]);

  useCommitEffect(() => (settings === null ? undefined : applySettings(settings)), [settings]);
  // Each line once, whatever is read again: the same file in another language.
  const told = useRef(new Set<string>());
  useEffect(() => {
    if (read === null) return;
    const news = (lines: readonly string[]) => lines.filter((line) => !told.current.has(line) && told.current.add(line));
    const moved = news(read.moved.map(({ path, theme, from, to }) => `${path} (${theme}): ${from} as ${to}`));
    if (moved.length > 0) console.info(['dotab: colours of the settings drawn lighter or darker than given, to stand out', ...moved].join('\n  '));
    const problems = news(read.problems.map(({ path, message }) => (path === '' ? `the settings: ${message}` : `${path} ${message}`)));
    if (problems.length > 0) console.error(['dotab: settings that cannot be used', ...problems].join('\n  '));
  }, [read]);

  const handle = useDotabSession<S, G>({
    ...sessionOptions,
    store,
    linkGroupPalette: () => (settings === null ? undefined
      : linkGroupNamesFor(settings, locale ?? document.documentElement.lang, ownNames)),
  });

  const [linked] = useState(createLinkedStore);
  const [dragScope] = useState(mintDragScope);
  const topics = givenTopics ?? pageTopics();

  // A link group that is gone leaves no transient state behind for a later group to find.
  const { linkGroups } = handle.session;
  useEffect(() => {
    linked.retain(new Set(linkGroups.map((group) => group.id)));
  }, [linked, linkGroups]);

  const environment = useMemo<DotabEnvironment>(
    () => ({ labels: JSON.parse(words) as DotabAllLabels, topics, linked, dragScope, settings }),
    [words, topics, linked, dragScope, settings],
  );

  return (
    <DotabHandleContext.Provider value={handle as unknown as DotabHandle}>
      <DotabEnvironmentContext.Provider value={environment}>{children}</DotabEnvironmentContext.Provider>
    </DotabHandleContext.Provider>
  );
}

/** Before paint in a browser; where there is no document (a server render) a plain effect, which never runs there. */
const useCommitEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

/** The settings as a text to compare them by, `null` for none; what is no JSON at all counts as one value. */
function valueKey(settings: unknown): string | null {
  if (settings === undefined) return null;
  try {
    return JSON.stringify(settings) ?? '';
  } catch {
    return '';
  }
}

/** A partial label set without the keys set to `undefined`, which would blank the English word. */
function definedOnly(labels: Partial<DotabAllLabels> | undefined): Partial<DotabAllLabels> {
  if (labels === undefined) return {};
  return Object.fromEntries(Object.entries(labels).filter(([, value]) => value !== undefined)) as Partial<DotabAllLabels>;
}
