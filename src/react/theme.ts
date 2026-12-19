import { useCallback, useEffect, useState } from 'react';

export type Theme = 'dark' | 'light';

/**
 * Explicit light and dark theming driven by a `data-theme` attribute on the document element,
 * which the stylesheet's token blocks key off. Dark is the default and matches bare `:root`, so
 * only a saved 'light' choice deviates. The attribute alone decides: no token follows the
 * system's `prefers-color-scheme`, which would draw half of one theme under the other's name.
 *
 * To spare a person who chose light a dark flash on load, set the attribute before the first
 * render, in the page's entry module: `applyTheme(readStoredTheme())`.
 */
export const THEME_STORAGE_KEY = 'dotab.theme';

export interface ThemeOptions {
  /** The `localStorage` key the choice is kept under. Programs on one origin that share it share the choice. */
  readonly storageKey?: string;
  /** The theme of a first visit. */
  readonly defaultTheme?: Theme;
}

export function readStoredTheme(options: ThemeOptions = {}): Theme {
  try {
    const value = localStorage.getItem(options.storageKey ?? THEME_STORAGE_KEY);
    if (value === 'light' || value === 'dark') return value;
  } catch {
    /* storage unavailable: fall back to the default */
  }
  return options.defaultTheme ?? 'dark';
}

/** Puts the theme on the document element, where the stylesheet reads it. */
export function applyTheme(theme: Theme): void {
  if (typeof document !== 'undefined') document.documentElement.setAttribute('data-theme', theme);
}

export function useTheme(options: ThemeOptions = {}): {
  readonly theme: Theme;
  readonly setTheme: (theme: Theme) => void;
  readonly toggle: () => void;
} {
  const storageKey = options.storageKey ?? THEME_STORAGE_KEY;
  const [theme, setTheme] = useState<Theme>(() => readStoredTheme(options));

  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem(storageKey, theme);
    } catch {
      /* best-effort: the live attribute is set regardless */
    }
  }, [theme, storageKey]);

  const toggle = useCallback(() => setTheme((current) => (current === 'dark' ? 'light' : 'dark')), []);
  return { theme, setTheme, toggle };
}
