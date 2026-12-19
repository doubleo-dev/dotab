/**
 * Topics: what one tab changes, the others read again by themselves.
 *
 * Two tabs that show the same thing each hold their own copy of it, so a change made in one
 * stands unseen in the other until something tells it. A tab that changes a thing announces the
 * thing's topic here (any string the program chooses: `'case:42'`, `'customers'`), and every tab
 * that shows it holds the topic's version as a reason to read again. A version is a counter,
 * nothing more: no payload travels, so the reader always fetches the truth itself.
 *
 * Link groups are the other way tabs stay in step: members of a group share one state (a cursor,
 * a selection) and follow each other's every move. Topics are for tabs that are not linked at
 * all and merely look at the same data.
 *
 * Only what is announced in this page is seen: a change made in another browser, or on the
 * server, reaches no tab here until the program announces it too (from a server event, say).
 *
 * The bus is free of React, so `node --test` exercises it directly.
 */

/** Counts how often each topic was announced and tells its listeners of every announcement. */
export interface TopicBus {
  /** How many times `topic` has been announced. */
  version(topic: string): number;
  /** These topics changed: everything reading one of them reads again. */
  announce(...topics: readonly string[]): void;
  /** Called after every announcement; returns the way to stop listening. */
  subscribe(listener: () => void): () => void;
}

/**
 * A bus of its own, for a program that wants its topics apart from the page's: handed to a
 * provider, only what is under that provider hears it.
 */
export function createTopicBus(): TopicBus {
  const versions = new Map<string, number>();
  const listeners = new Set<() => void>();
  return {
    version: (topic) => versions.get(topic) ?? 0,
    announce(...topics) {
      if (topics.length === 0) return;
      for (const topic of new Set(topics)) versions.set(topic, (versions.get(topic) ?? 0) + 1);
      // A listener may unsubscribe itself, or another, while being called.
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const PAGE_TOPICS = createTopicBus();

/**
 * The page's own bus: the one every provider uses unless it is handed another, and everything
 * outside a provider too. Code that is no component announces here (a handler of the server's
 * events, say: `pageTopics().announce('tasks')`), and every tab that reads the topic reads
 * again, in whichever desk of the page it sits.
 */
export function pageTopics(): TopicBus {
  return PAGE_TOPICS;
}
