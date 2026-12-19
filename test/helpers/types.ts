/**
 * The registry the tests hand the model: a few tab types in the shape a program registers them.
 * Most are single-instance, as most of a program's surfaces are; `viewer` and `editor` may be open
 * several times at once; `settings` and `editor` start from a state of their own.
 */

import { lookupTabTypes } from '../../src/core/session.ts';

export const TYPES = lookupTabTypes([
  { id: 'notes' },
  { id: 'calendar' },
  { id: 'mail' },
  { id: 'reports' },
  { id: 'tasks' },
  { id: 'settings', initialState: () => ({ section: 'general' }) },
  { id: 'viewer', multiInstance: true },
  { id: 'editor', multiInstance: true, initialState: () => ({ line: 1 }) },
]);
