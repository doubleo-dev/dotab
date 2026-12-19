/**
 * Session persistence: the window tree with its ratios, the open tab records with their state,
 * the link groups and the focused tab, as JSON.
 *
 * Encode and decode are pure (no `localStorage` reference), so they are tested directly under
 * `node --test`, which has no `localStorage` global; only the store made by
 * `createLocalStorageStore` touches the browser API, wrapped in `try`: private browsing, a full
 * quota or storage disabled outright must never break the desk, only fall it back to a default
 * session. The decoder never throws: anything that is not valid JSON in exactly this schema
 * decodes to `null`, the caller's cue to migrate or start afresh.
 *
 * Keep what is persisted free of secrets. A session names what was open, never who is signed in:
 * no token, password or key belongs in a tab's state, and nothing here treats the stored value
 * as a security boundary. Losing it on a cleared profile just means opening tabs again.
 */

import { repairSession, SESSION_VERSION, type LinkGroup, type Session, type TabRecord } from './session.ts';
import type { WindowNode } from './windowTree.ts';

/**
 * How a stored session is checked on load: guards for the program's own payloads, and tab types
 * renamed since it was stored.
 */
export interface DecodeOptions<S = unknown, G = unknown> {
  /**
   * Guards one tab's `state`, which is the program's own. Without it any JSON value is taken. A
   * session holding a state the guard refuses does not decode: a desk half understood is worse
   * than a fresh one. A program that can read the older shape does so where its desk starts
   * (`initialSession`), before anything is written over the stored value.
   */
  readonly isTabState?: (value: unknown, typeId: string) => value is S;
  /** Guards one link group's `shared` state. Without it any JSON value is taken. */
  readonly isShared?: (value: unknown) => value is G;
  /**
   * Forward-only tab-type aliases: a session persisted under a type's OLD id opens as the type it
   * became. One entry per rename, applied inside the decoder, with no key bump and no second
   * importer, because nothing about the session's SHAPE moved, only a type's name.
   */
  readonly renamedTabTypes?: Readonly<Record<string, string>>;
}

/** A session as the JSON text a store keeps. */
export function encodeSession<S, G>(session: Session<S, G>): string {
  return JSON.stringify(session);
}

/**
 * Returns `null` for anything that is not valid JSON or does not match the expected shape; never
 * throws. What decodes is brought back to a sound session (`repairSession`) before it is handed
 * out: ids unique, every strip id backed by a record, no tab lost, the focus on an open tab.
 */
export function decodeSession<S = unknown, G = unknown>(raw: string, options: DecodeOptions<S, G> = {}): Session<S, G> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isSessionShape(parsed)) return null;
  const aliased = aliasRenamedTabTypes(withPayloads(parsed), options.renamedTabTypes);
  const { isTabState, isShared } = options;
  if (isTabState && !aliased.tabs.every((tab) => isTabState(tab.state, tab.typeId))) return null;
  if (isShared && !aliased.linkGroups.every((group) => isShared(group.shared))) return null;
  return repairSession(aliased as Session<S, G>);
}

/**
 * JSON drops a key whose value is `undefined`, so a tab that held no state, or a group that
 * shared none, comes back without the key: it reads as `null`, which is what "none" is here.
 */
function withPayloads(session: Session): Session {
  const tabs = session.tabs.every((tab) => Object.hasOwn(tab, 'state'))
    ? session.tabs
    : session.tabs.map((tab) => (Object.hasOwn(tab, 'state') ? tab : { ...tab, state: null }));
  const linkGroups = session.linkGroups.every((group) => Object.hasOwn(group, 'shared'))
    ? session.linkGroups
    : session.linkGroups.map((group) => (Object.hasOwn(group, 'shared') ? group : { ...group, shared: null }));
  return tabs === session.tabs && linkGroups === session.linkGroups ? session : { ...session, tabs, linkGroups };
}

function aliasRenamedTabTypes(session: Session, renamed: Readonly<Record<string, string>> | undefined): Session {
  if (renamed === undefined) return session;
  const becomes = (typeId: string): string | undefined => (Object.hasOwn(renamed, typeId) ? renamed[typeId] : undefined);
  if (!session.tabs.some((tab) => becomes(tab.typeId) !== undefined)) return session;
  return {
    ...session,
    tabs: session.tabs.map((tab) => {
      const typeId = becomes(tab.typeId);
      return typeId === undefined ? tab : { ...tab, typeId };
    }),
  };
}

/* ── Stores ──────────────────────────────────────────────────────────────────────────────────── */

/** Where a session is kept between visits. Every method is best-effort and never throws. */
export interface SessionStore<S = unknown, G = unknown> {
  /** The stored session, or `null` when there is none or it does not decode. */
  load(): Session<S, G> | null;
  save(session: Session<S, G>): void;
  clear(): void;
}

/** The part of the Web Storage API a store needs; `localStorage` and `sessionStorage` both are one. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * A store over `localStorage` under one key (or over the `storage` handed in). The storage is
 * looked up at each call, never at creation, so a module that makes its store at import time
 * loads where there is no `localStorage` at all.
 */
export function createLocalStorageStore<S = unknown, G = unknown>(
  key: string,
  options: DecodeOptions<S, G> & { readonly storage?: StorageLike } = {},
): SessionStore<S, G> {
  const storage = (): StorageLike => options.storage ?? globalThis.localStorage;
  return {
    load() {
      try {
        const raw = storage().getItem(key);
        return raw ? decodeSession(raw, options) : null;
      } catch {
        return null;
      }
    },
    save(session) {
      try {
        storage().setItem(key, encodeSession(session));
      } catch {
        // Best-effort only: see the module comment.
      }
    },
    clear() {
      try {
        storage().removeItem(key);
      } catch {
        // See `save`.
      }
    },
  };
}

/** A store that keeps the session in memory: for tests, and for a desk that should not outlive its page. */
export function createMemoryStore<S = unknown, G = unknown>(initial: Session<S, G> | null = null): SessionStore<S, G> {
  let held = initial;
  return {
    load: () => held,
    save(session) {
      held = session;
    },
    clear() {
      held = null;
    },
  };
}

/* ── Shape guards ────────────────────────────────────────────────────────────────────────────── */

/** The shape of everything the model itself reads; `state` and `shared` are the program's to guard. */
function isSessionShape(value: unknown): value is Session {
  if (!isRecord(value)) return false;
  if (value.version !== SESSION_VERSION) return false;
  if (!isWindowNode(value.tree, 0)) return false;
  if (!Array.isArray(value.tabs) || !value.tabs.every(isTabRecord)) return false;
  if (!Array.isArray(value.linkGroups) || !value.linkGroups.every(isLinkGroup)) return false;
  if (value.focusedTabId !== null && typeof value.focusedTabId !== 'string') return false;
  return true;
}

/** A tree nested deeper than this is no desk a person built; refusing it keeps the recursion shallow. */
const MAX_TREE_DEPTH = 64;

function isWindowNode(value: unknown, depth: number): value is WindowNode {
  if (!isRecord(value) || depth > MAX_TREE_DEPTH) return false;
  if (value.type === 'leaf') {
    return (
      typeof value.id === 'string' &&
      Array.isArray(value.tabIds) &&
      value.tabIds.every((id) => typeof id === 'string') &&
      (value.activeTabId === null || typeof value.activeTabId === 'string')
    );
  }
  if (value.type === 'split') {
    return (
      typeof value.id === 'string' &&
      (value.direction === 'row' || value.direction === 'column') &&
      isFiniteNumber(value.ratio) &&
      isWindowNode(value.first, depth + 1) &&
      isWindowNode(value.second, depth + 1)
    );
  }
  return false;
}

function isTabRecord(value: unknown): value is TabRecord {
  if (!isRecord(value)) return false;
  if (typeof value.id !== 'string' || typeof value.typeId !== 'string') return false;
  if (value.title !== null && typeof value.title !== 'string') return false;
  return true;
}

function isLinkGroup(value: unknown): value is LinkGroup {
  if (!isRecord(value)) return false;
  if (typeof value.id !== 'string' || typeof value.name !== 'string') return false;
  if (!isFiniteNumber(value.paletteIndex)) return false;
  if (value.scope !== null && typeof value.scope !== 'string') return false;
  if (!Array.isArray(value.members) || !value.members.every((member) => typeof member === 'string')) return false;
  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
