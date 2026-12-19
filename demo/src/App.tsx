import { useEffect, useMemo, useState } from 'react';

import {
  AppFrame,
  Brand,
  Desk,
  DotabProvider,
  LocaleSwitch,
  RefreshButton,
  ThemeToggle,
  TopBar,
  TopBarButton,
  TopBarIdentity,
  TopBarSelect,
  defineTabType,
  lookupTabTypes,
  resolveOpenIntent,
  useDotab,
  useTheme,
  type LauncherCategory,
  type TabTypeDefinition,
} from 'dotab';
import { DOTAB_LOCALES, LOCALE_NAMES, labelsFor, type DotabLocale } from 'dotab/locales';

import { DOCUMENTS, findDocument } from './data.ts';
import { firstVisit, openLinkedPair } from './gestures.ts';
import AboutTab from './tabs/AboutTab.tsx';
import ControlsTab from './tabs/ControlsTab.tsx';
import { EMPTY_DOCUMENT_STATE, isDocumentState, type DocumentState, type SharedCursor } from './tabs/documentTab.ts';
import FaultTab from './tabs/FaultTab.tsx';
import NotesTab, { isNotesState, type NotesState } from './tabs/NotesTab.tsx';
import OutlineTab from './tabs/OutlineTab.tsx';
import PulseTab from './tabs/PulseTab.tsx';
import TaskTab, { isTaskState, type TaskState } from './tabs/TaskTab.tsx';
import TasksTab from './tabs/TasksTab.tsx';
import ViewerTab from './tabs/ViewerTab.tsx';

/** Everything a tab of the demo may hold. */
type DemoState = DocumentState | NotesState | TaskState | null;

const THEME_KEY = 'dotab.demo.theme';
const LOCALE_KEY = 'dotab.demo.locale';
const DESK_KEY = 'dotab.demo.desk.v1';

/** The demo's own words, in English and Korean; the desk's come from the library in five languages. */
const WORDS = {
  en: {
    notes: 'Notes', tasks: 'Tasks', task: 'Task', viewer: 'Viewer', outline: 'Outline', pulse: 'Pulse',
    fault: 'Fault', late: 'Loaded on demand', controls: 'Controls', about: 'About',
    work: 'Work', linked: 'Linked', checks: 'Checks', role: 'Role', engineer: 'Engineer', visitor: 'Visitor',
    pair: 'Linked pair', aboutThis: 'About this desk',
  },
  ko: {
    notes: '메모', tasks: '작업', task: '작업', viewer: '보기', outline: '개요', pulse: '맥박',
    fault: '오류', late: '필요할 때 불러오기', controls: '컨트롤', about: '정보',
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
    defineTabType({
      id: 'late', title: words.late, icon: 'LD', category: 'checks',
      // Held back for a moment so the "Loading…" a slow network would show can be seen.
      load: () => new Promise((resolve) => setTimeout(resolve, 400)).then(() => import('./tabs/LateTab.tsx')),
    }),
    defineTabType({ id: 'about', title: words.about, icon: 'AB', launchable: false, component: AboutTab }),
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

function isSharedCursor(value: unknown): value is SharedCursor {
  return typeof value === 'object' && value !== null && Number.isInteger((value as SharedCursor).line);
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

  return (
    <DotabProvider<DemoState, SharedCursor>
      types={types}
      storageKey={DESK_KEY}
      decode={{ isTabState: isDemoState, isShared: isSharedCursor }}
      initialSession={() => firstVisit<DemoState>(lookup)}
      labels={labelsFor(locale)}
    >
      <OpenIntents />
      <AppFrame
        topBar={<DemoTopBar words={words} locale={locale} onLocale={setLocale} role={role} onRole={setRole} />}
      >
        <Desk categories={categories} offers={offers} />
      </AppFrame>
    </DotabProvider>
  );
}

/**
 * A URL that names a tab opens it and gives way to the desk: `/open/viewer?doc=audit&line=12`,
 * or the fixed path `/tasks`. The session itself is never in the URL.
 */
function OpenIntents() {
  const { openTab, types } = useDotab<DemoState, SharedCursor>();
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
  const { actions, types } = useDotab<DemoState, SharedCursor>();
  return (
    <TopBar brand={<Brand name="DOTAB" mark="DO" theme={theme} />}>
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
      <TopBarButton glyph="?" label={words.aboutThis} onClick={() => actions.openTab({ typeId: 'about' })} testId="demo-about" />
      <ThemeToggle theme={theme} onToggle={toggle} />
      <LocaleSwitch
        locale={props.locale}
        locales={DOTAB_LOCALES.map((value) => ({ value, label: LOCALE_NAMES[value] }))}
        onChange={(value) => props.onLocale(value as DotabLocale)}
      />
      <RefreshButton />
    </TopBar>
  );
}
