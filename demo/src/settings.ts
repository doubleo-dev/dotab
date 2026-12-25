import { createContext } from 'react';

import type { DotabSettingsFile } from 'dotab';

import broken from '../settings/broken.json';
import dots from '../settings/dots.json';
import harbour from '../settings/harbour.json';
import plum from '../settings/plum.json';
import shared from '../settings/shared.json';

/**
 * The settings files the demo can be drawn with, by name; a program has one, `dotab.config.json`.
 * The broken one holds entries that cannot be used, and the shared one a name dotab's own Korean
 * words have too, for the checks.
 */
export const SETTINGS_FILES: Readonly<Record<string, DotabSettingsFile>> = {
  plum: plum as DotabSettingsFile,
  dots: dots as DotabSettingsFile,
  harbour: harbour as DotabSettingsFile,
  broken: broken as unknown as DotabSettingsFile,
  shared: shared as unknown as DotabSettingsFile,
};

/** The file `?settings=` names, or none: dotab's own look. */
export const askedSettings = (): string => new URLSearchParams(window.location.search).get('settings') ?? '';

/** The name of the file in force (the empty string for none), and the way to take another. */
export const DemoSettings = createContext<{ readonly name: string; readonly choose: (name: string) => void }>({ name: '', choose: () => {} });
