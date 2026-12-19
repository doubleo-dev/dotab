import { useCallback, useEffect, useState } from 'react';

import { applyTheme, readStoredTheme, storeTheme, type Theme, type ThemeOptions } from '../theme.ts';

/**
 * The theme as state: the stored choice to begin with, the document's attribute and the store
 * kept in step with it afterwards. Call it once, where the top bar is drawn: it gives the theme
 * toggle its two props and tells a brand with two logos which to show.
 */
export function useTheme(options: ThemeOptions = {}): {
  readonly theme: Theme;
  readonly setTheme: (theme: Theme) => void;
  readonly toggle: () => void;
} {
  const { storageKey, defaultTheme } = options;
  const [theme, setTheme] = useState<Theme>(() => readStoredTheme({ storageKey, defaultTheme }));

  useEffect(() => {
    applyTheme(theme);
    storeTheme(theme, { storageKey });
  }, [theme, storageKey]);

  const toggle = useCallback(() => setTheme((current) => (current === 'dark' ? 'light' : 'dark')), []);
  return { theme, setTheme, toggle };
}
