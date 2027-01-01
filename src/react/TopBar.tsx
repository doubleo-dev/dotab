import { useEffect, useRef, useState, type ReactNode } from 'react';

import { refreshTabs, tabsInView, type RefreshTab, type RefreshedTabs } from '../core/refresh.ts';
import { formatLabel, type DotabAllLabels } from '../locales/labels.ts';
import type { Theme } from '../theme.ts';
import { OwnSelect } from './OwnSelect.tsx';
import { useDotab, useDotabLabels } from './context.tsx';
import { useRefresh } from './tab.tsx';
import { COLLAPSE_MEDIA_QUERY, useViewportCollapsed } from './useViewportCollapsed.ts';

/* ── The frame ───────────────────────────────────────────────────────────────────────────────── */

/** What the frame takes: the bars, the content between them, and what floats over it all. */
export interface AppFrameProps {
  /** The bar above the desk: a `TopBar`. */
  readonly topBar?: ReactNode;
  /** The content under the bar: the `Desk`, alone or under a notice of the program's own. */
  readonly children: ReactNode;
  /** The thin bar under the content: a `BottomBar`. Without one the content reaches the foot of the window. */
  readonly bottomBar?: ReactNode;
  /** What floats over everything (a dialog, a panel): rendered after the content, outside its box. */
  readonly overlay?: ReactNode;
  /** The id the skip link jumps to. */
  readonly contentId?: string;
  readonly className?: string;
}

/**
 * The chrome of a program: one column filling the viewport, a top bar over the content and, where the
 * program gives one, a thin bar of figures under it. There is no sidebar and no bottom navigation:
 * surfaces are tabs, and the launcher on every window's strip is the navigation. The column has a definite height, which the desk needs: windows
 * inside a box of no height collapse to nothing.
 */
export function AppFrame({ topBar, children, bottomBar, overlay, contentId = 'dotab-content', className }: AppFrameProps) {
  const labels = useDotabLabels();
  return (
    <div className={`dotab-frame${className ? ` ${className}` : ''}`}>
      <a className="dotab-frame__skip-link" href={`#${contentId}`}>
        {labels.skipToContent}
      </a>
      {topBar}
      <main id={contentId} className="dotab-frame__content">
        {children}
      </main>
      {bottomBar}
      {overlay}
    </div>
  );
}

/* ── The bar and what goes on it ─────────────────────────────────────────────────────────────── */

/** What the top bar takes: the brand at its left and the items at its right. */
export interface TopBarProps {
  /** The program's mark at the left: a `Brand`, or an image of its own. */
  readonly brand?: ReactNode;
  /**
   * What stands at the right, in order: the program's own items (a picker, a badge, who is signed
   * in), then by custom the theme toggle, the language switch and, last, the refresh button.
   */
  readonly children?: ReactNode;
  readonly className?: string;
}

/**
 * The one bar above the desk: the brand at the left, everything else at the right. It is 48
 * pixels high and, under the collapse breakpoint, lets what does not fit wrap onto a second line
 * at the right instead of squeezing its buttons or running past the window.
 */
export function TopBar({ brand, children, className }: TopBarProps) {
  return (
    <header className={`dotab-topbar${className ? ` ${className}` : ''}`}>
      {brand}
      <div className="dotab-topbar__spacer" />
      {children}
    </header>
  );
}

/** What the brand takes: the program's name, and a mark or a logo. */
export interface BrandProps {
  /** The program's name: the text beside the mark, and the logo's alternative text. */
  readonly name: string;
  /** A short mark in a filled box before the name (`'DO'`), when there is no logo. */
  readonly mark?: string;
  /** The logo, in place of mark and name: one image, or one per theme. */
  readonly logo?: string | { readonly dark: string; readonly light: string };
  /** The theme in force, to choose between two logos. */
  readonly theme?: Theme;
}

/** The program's mark on the bar: its logo, or a short mark and its name in the house lettering. */
export function Brand({ name, mark, logo, theme = 'dark' }: BrandProps) {
  if (logo !== undefined) {
    const source = typeof logo === 'string' ? logo : theme === 'light' ? logo.light : logo.dark;
    return <img className="dotab-brand__logo" src={source} alt={name} />;
  }
  return (
    <span className="dotab-brand">
      {mark !== undefined && <span className="dotab-brand__mark" aria-hidden="true">{mark}</span>}
      <span className="dotab-brand__name">{name}</span>
    </span>
  );
}

/** A plain item of the bar: muted text, such as the name of what the program is connected to. */
export function TopBarItem({ children, muted, title }: {
  readonly children: ReactNode;
  /** Fainter still: nothing is there to name ("No server connected"). */
  readonly muted?: boolean;
  readonly title?: string;
}) {
  return (
    <span className={`dotab-topbar__item${muted ? ' dotab-topbar__item--none' : ''}`} title={title}>
      {children}
    </span>
  );
}

/** Who is signed in, set off from what is left of it by a rule; hidden where the bar is narrow. */
export function TopBarIdentity({ children, title }: { readonly children: ReactNode; readonly title?: string }) {
  return (
    <span className="dotab-topbar__identity" title={title}>
      {children}
    </span>
  );
}

/** What a select on the bar takes: its label, its options and the one chosen. */
export interface TopBarSelectProps {
  /** What is chosen here; shown small before the select, and only read out where the bar is narrow. */
  readonly label: string;
  readonly value: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly onChange: (value: string) => void;
}

/** A labelled select on the bar: the active one of several things (servers, workspaces, projects). */
export function TopBarSelect({ label, value, options, onChange }: TopBarSelectProps) {
  return (
    <label className="dotab-topbar__item">
      <span className="dotab-topbar__label">{label}</span>
      <OwnSelect value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </OwnSelect>
    </label>
  );
}

/**
 * The square button of the bar's right end: a glyph, a name for it, and what a press does. The
 * theme toggle and the refresh button are two of these.
 */
export function TopBarButton({ glyph, label, title, onClick, disabled, busy, pressed, testId }: {
  readonly glyph: ReactNode;
  /** The button's name, for a screen reader. */
  readonly label: string;
  /** The tooltip; the name unless given. */
  readonly title?: string;
  readonly onClick: () => void;
  readonly disabled?: boolean;
  /**
   * What a press began is still under way: the button says so and takes no press meanwhile, but keeps
   * the focus, which a disabled one loses.
   */
  readonly busy?: boolean;
  /** For a button that is a toggle: whether it is on. It is then drawn in the accent. */
  readonly pressed?: boolean;
  readonly testId?: string;
}) {
  return (
    <button
      type="button"
      className="dotab-topbar__button"
      onClick={busy ? undefined : onClick}
      disabled={disabled}
      aria-label={label}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      aria-pressed={pressed}
      title={title ?? label}
      data-testid={testId}
    >
      {glyph}
    </button>
  );
}

/**
 * The light and dark toggle: a sun while dark (a press goes light), a moon while light. The theme
 * is held once, by the program's own `useTheme()`, which also chooses the brand's logo:
 * `const { theme, toggle } = useTheme(); <ThemeToggle theme={theme} onToggle={toggle} />`.
 */
export function ThemeToggle({ theme, onToggle }: { readonly theme: Theme; readonly onToggle: () => void }) {
  const labels = useDotabLabels();
  return (
    <TopBarButton
      glyph={theme === 'dark' ? '\u2600' : '\u263E'}
      label={labels.toggleTheme}
      title={theme === 'dark' ? labels.toLightTheme : labels.toDarkTheme}
      onClick={onToggle}
      testId="dotab-theme-toggle"
    />
  );
}

/** What the language switch takes: the languages on offer and the one in use. */
export interface LocaleSwitchProps {
  readonly locale: string;
  /** The languages on offer, each named in itself (`dotab/locales` has `LOCALE_NAMES`). */
  readonly locales: readonly { readonly value: string; readonly label: string }[];
  readonly onChange: (locale: string) => void;
  /** With its label shown above the select, for a settings page; the bar uses the compact form. */
  readonly expanded?: boolean;
}

/** The language switch. On the bar it is the select alone, its label kept for a screen reader. */
export function LocaleSwitch({ locale, locales, onChange, expanded }: LocaleSwitchProps) {
  const labels = useDotabLabels();
  return (
    <label className={`dotab-locale-switch${expanded ? '' : ' dotab-locale-switch--compact'}`}>
      <span className="dotab-locale-switch__label">{labels.language}</span>
      <OwnSelect value={locale} onChange={(event) => onChange(event.target.value)} aria-label={labels.language}>
        {locales.map((candidate) => (
          <option key={candidate.value} value={candidate.value}>
            {candidate.label}
          </option>
        ))}
      </OwnSelect>
    </label>
  );
}

/** How long the refresh button rests after a press, so that a double press is one. */
const REFRESH_REST_MS = 800;

/**
 * The global refresh, at the far right of the bar: every data call that depends on `useRefresh`'s
 * generation reads again. `onRefresh` is for what the program refreshes beside it (probing its
 * servers again, say).
 */
export function RefreshButton({ onRefresh }: { readonly onRefresh?: () => void }) {
  const labels = useDotabLabels();
  const { refresh } = useRefresh();
  const [refreshing, setRefreshing] = useState(false);

  function refreshEverything() {
    if (refreshing) return;
    setRefreshing(true);
    refresh();
    onRefresh?.();
    window.setTimeout(() => setRefreshing(false), REFRESH_REST_MS);
  }

  return (
    <TopBarButton
      glyph={'\u21BB'}
      label={labels.refresh}
      title={refreshing ? labels.refreshing : labels.refresh}
      onClick={refreshEverything}
      disabled={refreshing}
      testId="dotab-refresh"
    />
  );
}

/** What `RefreshTabsButton` takes: the program's hook, and what it reads again beside the tabs. */
export interface RefreshTabsButtonProps<S = unknown> {
  /** Has one tab read what it shows again; see `RefreshTab`. Without it there is no button. */
  readonly refreshTab?: RefreshTab<S>;
  /** Called once a press, for what the program shows outside the tabs (the state of its servers, say). */
  readonly onRefresh?: () => void;
  /** The query below which the desk is one strip, when `Desk` was handed another (or `null`). */
  readonly collapseQuery?: string | null;
}

/** How long, in milliseconds, what became of a press stands under the button. */
const REFRESHED_SAID_MS = 6000;

/** What became of the tabs, in words: only what there is to say. */
function refreshedWords(done: RefreshedTabs, labels: DotabAllLabels): string {
  const parts = [[labels.tabsRefreshed, done.refreshed], [labels.tabsHeld, done.held], [labels.tabsFailed, done.failed]] as const;
  const said = parts.filter(([, ids]) => ids.length > 0).map(([word, ids]) => formatLabel(word, { count: ids.length }));
  return said.join(' ') || labels.noTabsToRefresh;
}

/**
 * Has every tab in view read again what it shows, at the far right of the bar: the tab in front of each
 * window, through the program's own `refreshTab`, and no tab behind another. It is busy while they
 * read, takes no second press meanwhile, and then says under itself, and to a screen reader, how many
 * were refreshed, held back or failed. It belongs inside the `DotabProvider`.
 */
export function RefreshTabsButton<S = unknown>({ refreshTab, onRefresh, collapseQuery = COLLAPSE_MEDIA_QUERY }: RefreshTabsButtonProps<S>) {
  const labels = useDotabLabels();
  const { session } = useDotab<S>();
  const collapsed = useViewportCollapsed(collapseQuery);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const running = useRef(false);

  useEffect(() => {
    if (said === '') return;
    const timer = window.setTimeout(() => setSaid(''), REFRESHED_SAID_MS);
    return () => window.clearTimeout(timer);
  }, [said]);

  if (refreshTab === undefined) return null;
  const hook = refreshTab;

  async function press() {
    // The state is drawn a moment later than a second press may come.
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setSaid('');
    // One whole turn of the glyph, however fast the tabs were.
    const turned = new Promise<void>((done) => { window.setTimeout(done, REFRESH_REST_MS); });
    try {
      onRefresh?.();
    } catch (error) {
      // The program's own mistake, told where it is looked for; the tabs are read all the same.
      console.error(error);
    }
    const done = await refreshTabs(tabsInView(session, { collapsed }), hook);
    await turned;
    running.current = false;
    setBusy(false);
    setSaid(refreshedWords(done, labels));
  }

  return (
    <span className="dotab-refresh-tabs">
      <TopBarButton
        glyph={(
          <svg className="dotab-refresh-tabs__glyph" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M13 8a5 5 0 1 1-1.46-3.54L13 5.9M13 2.6v3.3H9.7" />
          </svg>
        )}
        label={labels.refreshTabs}
        title={busy ? labels.refreshing : labels.refreshTabs}
        onClick={() => void press()}
        busy={busy}
        testId="dotab-refresh-tabs"
      />
      <span className="dotab-refresh-tabs__said" role="status">{said}</span>
    </span>
  );
}
