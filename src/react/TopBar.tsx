import { useState, type ReactNode } from 'react';

import { useDotabLabels } from './context.tsx';
import { useRefresh } from './tab.tsx';
import type { Theme } from '../theme.ts';

/* ── The frame ───────────────────────────────────────────────────────────────────────────────── */

/** What the frame takes: the bar, the content under it, and what floats over both. */
export interface AppFrameProps {
  /** The bar above the desk: a `TopBar`. */
  readonly topBar?: ReactNode;
  /** The content under the bar: the `Desk`, alone or under a notice of the program's own. */
  readonly children: ReactNode;
  /** What floats over everything (a dialog, a panel): rendered after the content, outside its box. */
  readonly overlay?: ReactNode;
  /** The id the skip link jumps to. */
  readonly contentId?: string;
  readonly className?: string;
}

/**
 * The chrome of a program: one column filling the viewport, a top bar over the content. There is
 * no sidebar and no bottom navigation: surfaces are tabs, and the launcher on every window's
 * strip is the navigation. The column has a definite height, which the desk needs: windows
 * inside a box of no height collapse to nothing.
 */
export function AppFrame({ topBar, children, overlay, contentId = 'dotab-content', className }: AppFrameProps) {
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
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * The square button of the bar's right end: a glyph, a name for it, and what a press does. The
 * theme toggle and the refresh button are two of these.
 */
export function TopBarButton({ glyph, label, title, onClick, disabled, pressed, testId }: {
  readonly glyph: ReactNode;
  /** The button's name, for a screen reader. */
  readonly label: string;
  /** The tooltip; the name unless given. */
  readonly title?: string;
  readonly onClick: () => void;
  readonly disabled?: boolean;
  /** For a button that is a toggle: whether it is on. It is then drawn in the accent. */
  readonly pressed?: boolean;
  readonly testId?: string;
}) {
  return (
    <button
      type="button"
      className="dotab-topbar__button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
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
      <select value={locale} onChange={(event) => onChange(event.target.value)} aria-label={labels.language}>
        {locales.map((candidate) => (
          <option key={candidate.value} value={candidate.value}>
            {candidate.label}
          </option>
        ))}
      </select>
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
