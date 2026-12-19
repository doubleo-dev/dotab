/**
 * Explicit light and dark theming driven by a `data-theme` attribute on the document element,
 * which the stylesheet's token blocks key off. Dark is the default and matches bare `:root`, so
 * only a saved 'light' choice deviates. The attribute alone decides: no token follows the
 * system's `prefers-color-scheme`, which would draw half of one theme under the other's name.
 *
 * Plain functions over the document and `localStorage`, with no React: a page rendered on a
 * server uses them as they are, and `useTheme` is the hook over them.
 *
 * To spare a person who chose light a dark flash on load, set the attribute before the first
 * paint, in the page's entry module or a script in its head: `applyTheme(readStoredTheme())`.
 */

/** The two themes of the look. */
export type Theme = 'dark' | 'light';

/** The `localStorage` key the choice of theme is kept under unless another is given. */
export const THEME_STORAGE_KEY = 'dotab.theme';

/** Where the choice of theme is kept, and the theme of a first visit. */
export interface ThemeOptions {
  /** The `localStorage` key the choice is kept under. Programs on one origin that share it share the choice. */
  readonly storageKey?: string;
  /** The theme of a first visit. */
  readonly defaultTheme?: Theme;
}

/** The theme a person chose, else the default; storage that is absent or throws reads as no choice. */
export function readStoredTheme(options: ThemeOptions = {}): Theme {
  try {
    const value = localStorage.getItem(options.storageKey ?? THEME_STORAGE_KEY);
    if (value === 'light' || value === 'dark') return value;
  } catch {
    /* no storage: the default theme */
  }
  return options.defaultTheme ?? 'dark';
}

/** Puts the theme on the document element, where the stylesheet reads it. */
export function applyTheme(theme: Theme): void {
  if (typeof document !== 'undefined') document.documentElement.setAttribute('data-theme', theme);
}

/** Keeps the choice for the next visit; best-effort, the live attribute is what counts. */
export function storeTheme(theme: Theme, options: ThemeOptions = {}): void {
  try {
    localStorage.setItem(options.storageKey ?? THEME_STORAGE_KEY, theme);
  } catch {
    /* no storage: the choice lasts as long as the page */
  }
}

/** The theme in force: what the document element says, else what is stored, else the default. */
export function currentTheme(options: ThemeOptions = {}): Theme {
  const attribute = typeof document === 'undefined' ? null : document.documentElement.getAttribute('data-theme');
  return attribute === 'light' || attribute === 'dark' ? attribute : readStoredTheme(options);
}

/** Turns the page to the other theme, keeps the choice, and answers the theme now in force. */
export function toggleTheme(options: ThemeOptions = {}): Theme {
  const next: Theme = currentTheme(options) === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  storeTheme(next, options);
  return next;
}
