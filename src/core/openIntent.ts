/**
 * Open intents: a URL carries an INTENT to open and focus one tab, never the session itself (the
 * session lives in storage; see `persistence.ts`). A program gives its fixed paths, each mapped
 * to a tab type, and one generic `<prefix><tabTypeId>` form covers every other registered type.
 * The router's only job is to call `resolveOpenIntent`, dispatch the intent and navigate back to
 * the desk, which is why this module is a pure function of `(pathname, search)`, tested without
 * any router.
 *
 * What the query string names is handed back as plain parameters: turning `?document=42` into a
 * tab's state is the program's own mapping. Carry in them only what means the same on another
 * machine and after a reload (an address, an identifier), never an id minted for one page load.
 */

import type { TabTypeLookup } from './session.ts';

/** A tab type to open and what the URL said of it. */
export interface OpenIntent {
  readonly typeId: string;
  /** The query string's parameters with a value, last one winning; empty values are left out. */
  readonly params: Readonly<Record<string, string>>;
}

/**
 * What `resolveOpenIntent` resolves against: the registry, the program's fixed paths and the
 * generic form's prefix.
 */
export interface OpenIntentOptions {
  /** Only a REGISTERED type resolves: an id the registry does not know yields `null`. */
  readonly types: TabTypeLookup;
  /**
   * Fixed paths and the tab types they open (`{ '/reports': 'reports' }`). A FIXED contract: the
   * paths are bookmarks people keep, so a path keeps meaning the same thing when a type is renamed.
   */
  readonly paths?: Readonly<Record<string, string>>;
  /** The generic form's prefix; `/open/` unless given. */
  readonly prefix?: string;
}

const DEFAULT_PREFIX = '/open/';

function paramsOf(search: string): Readonly<Record<string, string>> {
  const params: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [name, value] of new URLSearchParams(search)) {
    if (value.length > 0) params[name] = value;
  }
  return params;
}

/** A pathname with any trailing slashes dropped (the root stays `/`). */
function normalisePathname(pathname: string): string {
  let path = pathname;
  while (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);
  return path;
}

/**
 * Resolves a location to an open intent, or `null` when it names none: `/` is the desk itself, a
 * fixed path resolves through `paths`, and `<prefix><tabTypeId>` resolves any registered tab
 * type. An id the registry does not know yields `null` rather than a tab no surface can render.
 */
export function resolveOpenIntent(pathname: string, search: string, options: OpenIntentOptions): OpenIntent | null {
  const path = normalisePathname(pathname);
  if (path === '/') return null;

  const paths = options.paths;
  if (paths !== undefined && Object.hasOwn(paths, path)) {
    const typeId = paths[path]!;
    return options.types(typeId) ? { typeId, params: paramsOf(search) } : null;
  }

  const prefix = options.prefix ?? DEFAULT_PREFIX;
  if (path.startsWith(prefix)) {
    const typeId = path.slice(prefix.length);
    if (typeId.length === 0 || typeId.includes('/')) return null;
    if (!options.types(typeId)) return null;
    return { typeId, params: paramsOf(search) };
  }

  return null;
}
