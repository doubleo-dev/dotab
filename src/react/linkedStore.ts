/**
 * What the tabs of a link group share for the life of the page and no longer: a scroll position
 * in pixels, a zoom, a column layout. It is kept out of the session on purpose, so it is neither
 * written to storage on every wheel tick nor restored after a reload onto content that has moved.
 * What should survive a reload is the group's `shared` state in the session instead.
 *
 * One store per provider, keyed by a channel (a group's id) and a name the surfaces choose.
 * Plain TypeScript with no React, so `node --test` exercises it directly; `useLinkedState` is the
 * hook over it.
 */
export interface LinkedStore {
  /** The value held under `key` of `channel`, or `undefined` when none was ever set. */
  get(channel: string, key: string): unknown;
  set(channel: string, key: string, value: unknown): void;
  /** Called after every change; returns the way to stop listening. */
  subscribe(listener: () => void): () => void;
  /** Forgets every channel but these: a group that is gone leaves nothing behind. */
  retain(channels: ReadonlySet<string>): void;
}

/** A store of its own; a provider makes one for its desk. */
export function createLinkedStore(): LinkedStore {
  const channels = new Map<string, Map<string, unknown>>();
  const listeners = new Set<() => void>();
  return {
    get: (channel, key) => channels.get(channel)?.get(key),
    set(channel, key, value) {
      let held = channels.get(channel);
      if (held === undefined) {
        held = new Map();
        channels.set(channel, held);
      }
      if (held.has(key) && Object.is(held.get(key), value)) return;
      held.set(key, value);
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    retain(keep) {
      for (const channel of [...channels.keys()]) {
        if (!keep.has(channel)) channels.delete(channel);
      }
    },
  };
}
