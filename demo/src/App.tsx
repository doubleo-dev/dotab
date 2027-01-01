import { useEffect, useMemo, useState } from 'react';

import {
  AppFrame,
  Brand,
  Desk,
  DotabProvider,
  LocaleSwitch,
  RefreshButton,
  RefreshTabsButton,
  ThemeToggle,
  TopBar,
  TopBarButton,
  TopBarIdentity,
  TopBarSelect,
  defineTabType,
  lookupTabTypes,
  pageTopics,
  tabRefreshTopic,
  STACK_MEDIA_QUERY,
  resolveOpenIntent,
  useDotab,
  useTheme,
  type LauncherCategory,
  type LauncherEntry,
  type LauncherOptions,
  type Session,
  type TabTypeDefinition,
} from 'dotab';
import { DOTAB_LOCALES, LOCALE_NAMES, labelsFor, type DotabLocale } from 'dotab/locales';

import { DOCUMENTS, findDocument } from './data.ts';
import { FiguresBar, SHOWS_BAR } from './FiguresBar.tsx';
import { firstVisit, openLinkedPair } from './gestures.ts';
import { askedSettings, DemoSettings, SETTINGS_FILES } from './settings.ts';
import AboutTab from './tabs/AboutTab.tsx';
import ControlsTab from './tabs/ControlsTab.tsx';
import { EMPTY_DOCUMENT_STATE, isDocumentState, type DocumentState, type SharedCursor } from './tabs/documentTab.ts';
import FaultTab from './tabs/FaultTab.tsx';
import NotesTab, { isNotesState, type NotesState } from './tabs/NotesTab.tsx';
import OutlineTab from './tabs/OutlineTab.tsx';
import PulseTab from './tabs/PulseTab.tsx';
import TaskTab, { isSharedTask, isTaskState, type SharedTask, type TaskState } from './tabs/TaskTab.tsx';
import TasksTab from './tabs/TasksTab.tsx';
import ViewerTab from './tabs/ViewerTab.tsx';

/** Everything a tab of the demo may hold. */
type DemoState = DocumentState | NotesState | TaskState | null;

/** What a link group of the demo shares: a document's cursor, or the task pressed in the list. */
type DemoShared = SharedCursor | SharedTask;

/**
 * The desk as the demo keeps it: the session, and one value of the demo's own beside it, whether
 * the About tab is open. `followAbout` is the rule that ties the one to the other; the provider
 * applies it after every operation, and the top bar's button reads the value.
 */
type DemoSession = Session<DemoState, DemoShared> & { readonly aboutOpen?: boolean };

function followAbout(session: Session<DemoState, DemoShared>): Session<DemoState, DemoShared> {
  const open = session.tabs.some((tab) => tab.typeId === 'about');
  if ((session as DemoSession).aboutOpen === open) return session;
  const next: DemoSession = { ...session, aboutOpen: open };
  return next;
}

/** `?refresh=view`: the bar ends with the refresh of the tabs in view, in place of the one that reaches every tab. */
const REFRESHES_IN_VIEW = new URLSearchParams(window.location.search).get('refresh') === 'view';

/** What the demo's checks read: the failures the desk told the program of, and the refreshes. */
const demoLog: { errors: { tab: string; message: string }[]; refreshes: number; chosen: { id: string; windowId: string }[]; reads: number; without: string[] } = { errors: [], refreshes: 0, chosen: [], reads: 0, without: [] };
Object.assign(window, { demoLog });

/** How often the type that fails its first load has been asked for. */
let flakyLoads = 0;

// The two surfaces loaded on demand, each by one function for the life of the page: the registry
// is built anew when the language changes, and a tab keeps its surface because this stays the same.
// The first is held back for a moment so the "Loading…" a slow network would show can be seen;
// the second fails the first time it is asked for, as a load over a network may, and Retry loads it again.
const loadLate = () => new Promise((resolve) => setTimeout(resolve, 400)).then(() => import('./tabs/LateTab.tsx'));
const loadFlaky = () => {
  flakyLoads += 1;
  return flakyLoads === 1 ? Promise.reject(new Error('The demo failed this load on purpose.')) : import('./tabs/LateTab.tsx');
};

/** The brand as a picture, one per theme: the mark, and the name in that theme's ink. */
const logo = (ink: string): string => `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="112" height="22" viewBox="0 0 112 22"><rect width="30" height="22" rx="4" fill="#4fd1c5"/><text x="15" y="16" text-anchor="middle" font-family="monospace" font-weight="700" font-size="13" fill="#04231f">DO</text><text x="38" y="16" font-family="sans-serif" font-weight="700" font-size="15" letter-spacing="1" fill="${ink}">DOTAB</text></svg>`,
)}`;
const LOGOS = { dark: logo('#e6eaf0'), light: logo('#16202b') };

const THEME_KEY = 'dotab.demo.theme';
const LOCALE_KEY = 'dotab.demo.locale';
const DESK_KEY = 'dotab.demo.desk.v1';

/** The demo's own words, in English and Korean; the desk's come from the library in five languages. */
const WORDS = {
  en: {
    notes: 'Notes', tasks: 'Tasks', task: 'Task', viewer: 'Viewer', outline: 'Outline', pulse: 'Pulse',
    fault: 'Fault', late: 'Loaded on demand', flaky: 'Loads at the second try', controls: 'Controls', about: 'About',
    work: 'Work', linked: 'Linked', checks: 'Checks', role: 'Role', engineer: 'Engineer', visitor: 'Visitor',
    pair: 'Linked pair', aboutThis: 'About this desk',
  },
  ko: {
    notes: '메모', tasks: '작업', task: '작업', viewer: '보기', outline: '개요', pulse: '맥박',
    fault: '오류', late: '필요할 때 불러오기', flaky: '두 번째에 불러오기', controls: '컨트롤', about: '정보',
    work: '업무', linked: '링크', checks: '점검', role: '역할', engineer: '엔지니어', visitor: '방문자',
    pair: '링크된 쌍', aboutThis: '이 데스크 정보',
  },
} as const;
type Words = { readonly [K in keyof typeof WORDS.en]: string };
const wordsFor = (locale: DotabLocale): Words => (locale === 'ko' ? WORDS.ko : WORDS.en);

const documentName = (state: unknown): string | null =>
  (isDocumentState(state) ? findDocument(state.docId)?.name ?? null : null);

/** The registry: every surface the demo offers, declared once. */
function makeTypes(words: Words): readonly TabTypeDefinition[] {
  return [
    defineTabType<NotesState>({
      id: 'notes', title: words.notes, icon: 'NT', category: 'work',
      initialState: () => ({ kind: 'notes', text: '' }), component: NotesTab,
    }),
    defineTabType({ id: 'tasks', title: words.tasks, icon: 'TK', category: 'work', component: TasksTab }),
    defineTabType<TaskState>({
      id: 'task', title: words.task, icon: 'TA', multiInstance: true, launchable: false, component: TaskTab,
      nameOf: (tab) => (isTaskState(tab.state) ? tab.state.title : null),
    }),
    defineTabType({ id: 'controls', title: words.controls, icon: 'CT', category: 'work', component: ControlsTab }),
    defineTabType<DocumentState>({
      id: 'viewer', title: words.viewer, icon: 'VW', category: 'linked', multiInstance: true,
      initialState: () => EMPTY_DOCUMENT_STATE, component: ViewerTab, nameOf: (tab) => documentName(tab.state),
    }),
    defineTabType<DocumentState>({
      id: 'outline', title: words.outline, icon: 'OL', category: 'linked', multiInstance: true,
      initialState: () => EMPTY_DOCUMENT_STATE, component: OutlineTab,
    }),
    defineTabType({ id: 'pulse', title: words.pulse, icon: 'PL', category: 'checks', multiInstance: true, component: PulseTab }),
    defineTabType({ id: 'fault', title: words.fault, icon: 'FT', category: 'checks', multiInstance: true, component: FaultTab }),
    defineTabType({ id: 'late', title: words.late, icon: 'LD', category: 'checks', load: loadLate }),
    defineTabType({ id: 'flaky', title: words.flaky, icon: 'FL', category: 'checks', load: loadFlaky }),
    // Its name says what it is: no glyph.
    defineTabType({ id: 'about', title: words.about, icon: null, launchable: false, component: AboutTab }),
  ];
}

/** A stored tab is taken back only with a state its type can read. */
function isDemoState(value: unknown, typeId: string): value is DemoState {
  if (value === null) return true;
  if (typeId === 'notes') return isNotesState(value);
  if (typeId === 'task') return isTaskState(value);
  if (typeId === 'viewer' || typeId === 'outline') return isDocumentState(value);
  return true;
}

function isDemoShared(value: unknown): value is DemoShared {
  return isSharedTask(value) || (typeof value === 'object' && value !== null && Number.isInteger((value as SharedCursor).line));
}

function readLocale(): DotabLocale {
  try {
    const stored = localStorage.getItem(LOCALE_KEY);
    if (stored !== null && (DOTAB_LOCALES as readonly string[]).includes(stored)) return stored as DotabLocale;
  } catch {
    /* no storage: English */
  }
  return 'en';
}

export default function App() {
  const [locale, setLocale] = useState<DotabLocale>(readLocale);
  const [role, setRole] = useState<'engineer' | 'visitor'>('engineer');
  // The desk off the screen, as behind another page of the program, while its provider stays (for the checks).
  const [away, setAway] = useState(false);
  const [settingsName, setSettingsName] = useState(askedSettings);
  const words = wordsFor(locale);
  const types = useMemo(() => makeTypes(words), [words]);
  const lookup = useMemo(() => lookupTabTypes(types), [types]);
  const categories = useMemo<readonly LauncherCategory[]>(
    () => [{ id: 'work', title: words.work }, { id: 'linked', title: words.linked }, { id: 'checks', title: words.checks }],
    [words],
  );
  // The Checks are an engineer's: a visitor's launcher does not offer them. Presentation only.
  const offers = useMemo(() => (type: TabTypeDefinition) => role === 'engineer' || type.category !== 'checks', [role]);

  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      localStorage.setItem(LOCALE_KEY, locale);
    } catch {
      /* best-effort */
    }
  }, [locale]);

  // The file chosen in the About tab, and by the demo's checks.
  const demoSettings = useMemo(() => ({ name: settingsName, choose: setSettingsName }), [settingsName]);
  useEffect(() => {
    Object.assign(window, { demoSettings: setSettingsName, demoAway: setAway });
  }, []);

  return (
    <DemoSettings.Provider value={demoSettings}>
    <DotabProvider<DemoState, DemoShared>
      types={types}
      storageKey={DESK_KEY}
      decode={{ isTabState: isDemoState, isShared: isDemoShared }}
      initialSession={() => firstVisit<DemoState, DemoShared>(lookup)}
      reconcile={followAbout}
      labels={labelsFor(locale)}
      // A new object at every render, as a program that parses its file in place hands over.
      settings={structuredClone(SETTINGS_FILES[settingsName])}
    >
      <OpenIntents />
      <AppFrame
        topBar={<DemoTopBar words={words} locale={locale} onLocale={setLocale} role={role} onRole={setRole} />}
        bottomBar={SHOWS_BAR ? <FiguresBar /> : undefined}
      >
        {away ? <p id="demo-away" data-settings={settingsName}>Another page of the program</p> : <DemoDesk categories={categories} offers={offers} />}
      </AppFrame>
    </DotabProvider>
    </DemoSettings.Provider>
  );
}

/**
 * The desk as a program might well write it: under a component that reads the session, and so
 * renders with every change of it, and handed a `loading` and an `onTabError` written in place.
 * Neither makes a surface render again. `?collapse=never` keeps the windows at any width, and
 * `?offers=none` has the launcher offer nothing (for the checks of an empty window with no entry).
 * `?launcher=documents` has the launcher list the demo's documents, grouped, in place of the types
 * (a program's own entries: choosing one opens a viewer on it in that window); `?launcher=empty`
 * lists none, `?launcher=many` forty, for the checks of a long list, and `?launcher=counting` one
 * entry that says how many times the entries have been read, for the checks of when they are;
 * `?launcher=throwing` has `entries()` throw and `?launcher=refusing` has `onChoose` throw;
 * `?launcher=nested` lists a list with its items under it, between other entries;
 * `?launcher=ragged` gives good rows among rows that cannot be drawn.
 * `?launcher=figures` lists names with figures in them, and one entry twice;
 * `?keys=none` gives the launcher's entries no key, and `?keys=letters` letters by their place.
 */
const offerNothing = (): boolean => false;
const letterKeys = (_entry: LauncherEntry, place: number) => 'nopq'[place];

/** The entries the demo's launcher lists when `?launcher=` asks for some, by kind. */
function demoEntries(kind: string): readonly LauncherEntry[] {
  if (kind === 'documents') {
    return DOCUMENTS.map((document, index) => ({
      id: document.id,
      label: document.name,
      detail: `${document.lines.length} lines`,
      glyph: 'DO',
      group: index === 1 ? 'Audits' : 'Handbooks',
    }));
  }
  if (kind === 'ragged') {
    // Rows a program might give by mistake: they cost themselves, not the launcher.
    return [
      { id: 'first', label: 'First good row', group: 'Rows' },
      null,
      { id: 'unlabelled' },
      { id: 'second', label: 'Second good row', group: 'Rows' },
    ] as unknown as readonly LauncherEntry[];
  }
  if (kind === 'nested') {
    // A list with its items under it, one with a very long name;
    // `demoLog.without` takes entries away, as a program's list changes.
    const there = (entry: LauncherEntry) => !demoLog.without.includes(entry.id);
    return [
      { id: 'projects', label: 'Projects', glyph: 'PR', children: [
        { id: 'alpha', label: 'Alpha', detail: 'The first project', glyph: 'P' },
        { id: 'chogyeok', label: '초격차26-1', detail: '2026년 초격차 스타트업 프로젝트', glyph: 'P' },
        { id: 'long', label: `Assembly ${'of a very long name '.repeat(12)}`, detail: 'A second line '.repeat(20), glyph: 'P' },
      ].filter(there) },
      { id: 'calculator', label: 'Calculator', glyph: 'CA' },
      { id: 'archive', label: 'Archive', glyph: 'AR' },
    ].filter(there);
  }
  if (kind === 'figures') {
    // Names with figures in them, and one entry listed twice.
    const twice: LauncherEntry = { id: 'twice', label: 'Twice' };
    return [twice, { id: 'a1', label: 'A1 sheet' }, { id: 'a3', label: 'A3 sheet' }, twice, { id: 'plan', label: 'Plan 26-1' }];
  }
  if (kind === 'counting') return [{ id: 'counted', label: 'Counted', detail: `read ${demoLog.reads}` }];
  if (kind === 'many') {
    return Array.from({ length: 40 }, (_, index) => ({
      id: `entry-${index + 1}`,
      label: `Entry ${index + 1}`,
      detail: `The ${index + 1}th of forty entries, with a second line long enough to be cut short at the edge of the menu, whatever its width`,
      group: index < 20 ? 'First twenty' : 'Last twenty',
    }));
  }
  return [];
}

function DemoDesk(props: { readonly categories: readonly LauncherCategory[]; readonly offers: (type: TabTypeDefinition) => boolean }) {
  const { session } = useDotab<DemoState, DemoShared>();
  const search = new URLSearchParams(window.location.search);
  const never = search.get('collapse') === 'never';
  // `?narrow=divide`: the desk divides on a narrow screen too, downwards on one taller than wide;
  // `?narrow=stack`: downwards on every screen.
  const divides = search.get('narrow') === 'divide';
  const stacks = search.get('narrow') === 'stack';
  // `?narrow=headings`: narrow headings alone; the two above have them too.
  const headings = divides || stacks || search.get('narrow') === 'headings';
  const none = search.get('offers') === 'none';
  const listing = search.get('launcher');
  const keys = search.get('keys');
  const { actions } = useDotab<DemoState, DemoShared>();
  const launcher = useMemo<LauncherOptions | undefined>(() => (listing === null ? undefined : {
    entries: () => {
      demoLog.reads += 1;
      if (listing === 'throwing') throw new Error('The demo broke its entries on purpose.');
      return demoEntries(listing === 'refusing' ? 'documents' : listing);
    },
    onChoose: (entry, { windowId }) => {
      demoLog.chosen.push({ id: entry.id, windowId });
      if (listing === 'refusing') throw new Error('The demo refused this choice on purpose.');
      if (findDocument(entry.id) !== null) {
        actions.openTab({ typeId: 'viewer', windowId, state: { kind: 'document', docId: entry.id, line: 0 } });
      }
    },
    ...(listing === 'empty' ? { empty: 'No document to open' } : {}),
  }), [listing, actions]);
  return (
    <Desk
      launcher={launcher}
      launcherShortcuts={keys === 'none' ? false : keys === 'letters' ? letterKeys : undefined}
      categories={props.categories}
      offers={none ? offerNothing : props.offers}
      collapseQuery={never || divides || stacks ? null : undefined}
      narrowHeadings={headings || undefined}
      stackQuery={stacks ? 'all' : divides ? STACK_MEDIA_QUERY : undefined}
      loading={<div className="dotab-tab-loading" data-open-tabs={session.tabs.length}>Loading…</div>}
      onTabError={(error, _info, tab) => {
        demoLog.errors.push({ tab: tab.id, message: error.message });
      }}
    />
  );
}

/**
 * A URL that names a tab opens it and gives way to the desk: `/open/viewer?doc=audit&line=12`,
 * or the fixed path `/tasks`. The session itself is never in the URL.
 */
function OpenIntents() {
  const { openTab, types } = useDotab<DemoState, DemoShared>();
  useEffect(() => {
    const intent = resolveOpenIntent(window.location.pathname, window.location.search, {
      types: lookupTabTypes(types),
      paths: { '/tasks': 'tasks' },
    });
    if (intent === null) return;
    const { doc, line } = intent.params;
    const known = DOCUMENTS.some((document) => document.id === doc);
    const state: DemoState | undefined = (intent.typeId === 'viewer' || intent.typeId === 'outline') && doc !== undefined && known
      ? { kind: 'document', docId: doc, line: Math.max(0, Math.trunc(Number(line) || 1) - 1) }
      : undefined;
    openTab(state === undefined ? { typeId: intent.typeId } : { typeId: intent.typeId, state });
    window.history.replaceState(null, '', '/');
    // Once, for the address the page was opened at.
  }, []);
  return null;
}

function DemoTopBar(props: {
  readonly words: Words;
  readonly locale: DotabLocale;
  readonly onLocale: (locale: DotabLocale) => void;
  readonly role: 'engineer' | 'visitor';
  readonly onRole: (role: 'engineer' | 'visitor') => void;
}) {
  const { words } = props;
  const { theme, toggle } = useTheme({ storageKey: THEME_KEY });
  const { actions, types, session } = useDotab<DemoState, DemoShared>();
  const aboutOpen = (session as DemoSession).aboutOpen === true;
  return (
    <TopBar brand={<Brand name="DOTAB" logo={LOGOS} theme={theme} />}>
      <button
        type="button"
        className="dotab-button dotab-button--small"
        onClick={() => actions.dispatch((session) => openLinkedPair(session, 'audit', lookupTabTypes(types)))}
        data-testid="demo-linked-pair"
      >
        {words.pair}
      </button>
      <TopBarSelect
        label={words.role}
        value={props.role}
        options={[{ value: 'engineer', label: words.engineer }, { value: 'visitor', label: words.visitor }]}
        onChange={(value) => props.onRole(value === 'visitor' ? 'visitor' : 'engineer')}
      />
      <span className="dotab-badge dotab-badge--muted">demo</span>
      <TopBarIdentity>demo · {props.role === 'engineer' ? words.engineer : words.visitor}</TopBarIdentity>
      <TopBarButton glyph="?" label={words.aboutThis} pressed={aboutOpen} onClick={() => actions.openTab({ typeId: 'about' })} testId="demo-about" />
      <ThemeToggle theme={theme} onToggle={toggle} />
      <LocaleSwitch
        locale={props.locale}
        locales={DOTAB_LOCALES.map((value) => ({ value, label: LOCALE_NAMES[value] }))}
        onChange={(value) => props.onLocale(value as DotabLocale)}
      />
      {REFRESHES_IN_VIEW ? (
        <RefreshTabsButton
          refreshTab={(tab) => pageTopics().announce(tabRefreshTopic(tab.id))}
          onRefresh={() => {
            demoLog.refreshes += 1;
          }}
        />
      ) : (
        <RefreshButton
          onRefresh={() => {
            demoLog.refreshes += 1;
          }}
        />
      )}
    </TopBar>
  );
}
