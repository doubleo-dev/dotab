import { useEffect, useState } from 'react';

/**
 * The desk's collapse breakpoint: the SAME 767px threshold as the `@media (max-width: 767px)`
 * block of the stylesheet, restated here as a `matchMedia` query so the desk's collapse and the
 * top bar's own narrow layout cannot drift apart.
 */
export const COLLAPSE_MEDIA_QUERY = '(max-width: 767px)';

/**
 * A screen no wider than the collapse breakpoint and taller than wide (or square), or one under 600
 * pixels wide whatever its height: the query a program hands `Desk` as `stackQuery` to have its
 * windows one below the other there. The second part is for a phone whose browser shrinks the page
 * for its on-screen keyboard: wider than tall for as long as somebody types, it stays as it was.
 */
export const STACK_MEDIA_QUERY = '(max-width: 767px) and (orientation: portrait), (max-width: 599.98px)';

function matches(query: string | null): boolean {
  if (query === null || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(query).matches;
}

/**
 * Whether the viewport is below the collapse breakpoint. The flag is the ONLY thing the desk
 * reads: the collapsed rendering itself is `projectSession`'s pure projection. `null` never
 * collapses, for a desk that sits in a place of fixed size.
 */
export function useViewportCollapsed(query: string | null = COLLAPSE_MEDIA_QUERY): boolean {
  const [collapsed, setCollapsed] = useState(() => matches(query));

  useEffect(() => {
    if (query === null || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      setCollapsed(false);
      return;
    }
    const media = window.matchMedia(query);
    const handleChange = (event: MediaQueryListEvent) => setCollapsed(event.matches);
    media.addEventListener('change', handleChange);
    setCollapsed(media.matches);
    return () => media.removeEventListener('change', handleChange);
  }, [query]);

  return collapsed;
}
