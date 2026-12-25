/**
 * The settings a program keeps in a file (`dotab.config.json` by custom) and hands to dotab as the
 * object parsed from it: the theme's colour, the names and colours new link groups are given, and
 * whether a tab shows its group by its own colour or by a dot.
 *
 * ## Read once, and never refused whole
 *
 * `readSettings` takes whatever the file held. What is left out is dotab's own look; what cannot be
 * used costs that one entry, which falls back to dotab's own, and is listed as a problem.
 *
 * ## One colour in, a family out
 *
 * A program gives a colour; what is drawn from it is derived per theme, and checked on the colours
 * as they are drawn: every ink reads at 4.5:1 on every ground, whatever colour was given. The
 * checks stand on dotab's own surfaces and inks (`tokens.css`): a program that sets those tokens
 * again takes that care over.
 *
 * Plain data and pure functions; `applySettings` puts the result on the page.
 */

import { contrast, formatColour, fromLch, layOver, parseColour, toLch, type Colour, type Lch } from './colour.ts';
import { LINK_GROUP_PALETTE } from './palette.ts';

/** How a tab shows its link group: by its own ground and line (`tab`), or by a dot after its name (`dot`). */
export type LinkSign = 'tab' | 'dot';

/** The theme's colour in one theme, with any of its derived colours given outright. */
export interface AccentInFile {
  readonly colour: string;
  /** Links, the line of the tab in front, focus rings. */
  readonly strong?: string;
  /** The ground of the tab in front and of a selection. */
  readonly soft?: string;
  /** The heading of the focused window. */
  readonly wash?: string;
  /** Text set on the colour itself. */
  readonly on?: string;
}

/** A link group's colour in one theme, with what is drawn from it given outright. */
export interface LinkColourInFile {
  readonly colour: string;
  /** The line along its tabs' top, or their dot, and the group's mark in the link control. */
  readonly line?: string;
  /** Laid over the window's heading: once behind, twice in front. */
  readonly ground?: string;
}

/** One value for both themes, or one for each; a theme left out takes the other's. */
export type PerTheme<T> = string | { readonly dark?: string | T; readonly light?: string | T };

/** An entry of the palette as the file writes it. */
export interface LinkGroupInFile {
  /** The name a new group is given: one for every language, or one per language tag (`{ "en": "Red", "ko": "빨강" }`). */
  readonly name?: string | Readonly<Record<string, string>>;
  readonly colour?: PerTheme<LinkColourInFile>;
}

/** The settings as the file writes them; everything may be left out. */
export interface DotabSettingsFile {
  readonly $schema?: string;
  readonly theme?: { readonly accent?: PerTheme<AccentInFile> };
  readonly linkGroups?: {
    readonly sign?: LinkSign;
    /** One to eight entries, in the order new groups take them. */
    readonly palette?: readonly LinkGroupInFile[];
  };
}

/** The accent's family in one theme, as a stylesheet writes each colour. */
export interface AccentColours {
  readonly accent: string;
  readonly strong: string;
  readonly soft: string;
  readonly wash: string;
  readonly on: string;
}

/** What a link group is drawn with in one theme: its line (and its dot), and its tabs' ground. */
export interface LinkGroupColours {
  readonly line: string;
  readonly ground: string;
}

/** An entry of the palette, read. */
export interface LinkGroupSetting {
  /** One name, one per language tag, or `null` for the label set's own name of this place. */
  readonly name: string | Readonly<Record<string, string>> | null;
  readonly dark: LinkGroupColours;
  readonly light: LinkGroupColours;
}

/** The settings, read: complete, and every colour checked. */
export interface DotabSettings {
  readonly theme: { readonly dark: AccentColours; readonly light: AccentColours };
  readonly linkGroups: { readonly sign: LinkSign; readonly palette: readonly LinkGroupSetting[] };
}

/** An entry of the file that could not be used, and what was done instead. */
export interface SettingsProblem {
  /** Where it stands: `linkGroups.palette[2].colour.dark`. */
  readonly path: string;
  readonly message: string;
}

/** A colour of the file that is drawn lighter or darker than it was given, so that it stands out in one theme. */
export interface MovedColour {
  /** Where it was given: `theme.accent`, or `linkGroups.palette[2].colour.dark`. */
  readonly path: string;
  /** The theme it was moved for: a colour given once, for both, may move in one alone. */
  readonly theme: 'dark' | 'light';
  readonly from: string;
  readonly to: string;
}

type ThemeName = 'dark' | 'light';
const THEMES: readonly ThemeName[] = ['dark', 'light'];

/** dotab's own look, which `tokens.css` holds too (`test/settings.test.ts` holds the two together). */
export const DEFAULT_SETTINGS: DotabSettings = {
  theme: {
    dark: { accent: '#4fd1c5', strong: '#6ee7db', soft: 'rgba(79, 209, 197, 0.18)', wash: 'rgba(79, 209, 197, 0.08)', on: '#011412' },
    light: { accent: '#0d9488', strong: '#0f766e', soft: 'rgba(13, 148, 136, 0.14)', wash: 'rgba(13, 148, 136, 0.07)', on: '#011412' },
  },
  linkGroups: {
    sign: 'tab',
    palette: ([
      ['#d1ab5f', 'rgba(93, 74, 34, 0.45)', '#977007', 'rgba(240, 210, 149, 0.42)'],
      ['#56b1da', 'rgba(36, 83, 104, 0.45)', '#037fa9', 'rgba(162, 224, 254, 0.42)'],
      ['#b195dc', 'rgba(83, 69, 105, 0.45)', '#8261b1', 'rgba(222, 203, 255, 0.42)'],
      ['#90b269', 'rgba(66, 84, 46, 0.45)', '#5d8228', 'rgba(197, 225, 166, 0.42)'],
      ['#db889f', 'rgba(105, 62, 74, 0.45)', '#ae516f', 'rgba(255, 195, 210, 0.42)'],
      ['#9fa4b8', 'rgba(76, 79, 92, 0.45)', '#6b7086', 'rgba(204, 208, 227, 0.42)'],
      ['#55ba9c', 'rgba(36, 88, 72, 0.45)', '#03896c', 'rgba(155, 233, 206, 0.42)'],
      ['#dc8e6f', 'rgba(106, 66, 49, 0.45)', '#af5832', 'rgba(254, 200, 178, 0.42)'],
    ] as const).map(([line, ground, lightLine, lightGround]) => ({ name: null, dark: { line, ground }, light: { line: lightLine, ground: lightGround } })),
  },
};

/** The most entries a palette holds: the sheet's eight, past which pastels are no longer told apart. */
const MOST_ENTRIES = LINK_GROUP_PALETTE.length;

/* ── What the colours are checked against, and the rule they are derived by ─────────────────── */

const known = (value: string): Colour => parseColour(value)!;

/** One theme's surfaces and inks, as `tokens.css` gives them, and how a family is made in it. */
interface Rule {
  readonly raised: Colour;
  readonly surfaces: readonly Colour[];
  readonly text: Colour;
  readonly muted: Colour;
  readonly faint: Colour;
  readonly danger: Colour;
  /** The way an ink's lightness goes to stand out more: lighter on dark, darker on light. */
  readonly away: 1 | -1;
  /** How much further that way the strong accent stands from the accent, and the lightness the step stops at, short of white and black. */
  readonly strongStep: number;
  readonly strongEnd: number;
  readonly softAlpha: number;
  readonly washAlpha: number;
  /** A group's ground: its lightness, the share of the colour's chroma it keeps, the most of it, its opacity. */
  readonly ground: { readonly l: number; readonly share: number; readonly most: number; readonly alpha: number };
}

const RULES: Readonly<Record<ThemeName, Rule>> = {
  dark: {
    raised: known('#10141a'),
    surfaces: ['#0a0d11', '#10141a', '#141920'].map(known),
    text: known('#e6eaf0'), muted: known('#93a0b0'), faint: known('#808b99'), danger: known('#e85f5f'),
    away: 1, strongStep: 0.07, strongEnd: 0.93, softAlpha: 0.18, washAlpha: 0.08,
    ground: { l: 0.42, share: 0.65, most: 0.062, alpha: 0.45 },
  },
  light: {
    raised: known('#ffffff'),
    surfaces: ['#f5f7f9', '#ffffff', '#eef1f4'].map(known),
    text: known('#16202b'), muted: known('#55636f'), faint: known('#626e7c'), danger: known('#b91c1c'),
    away: -1, strongStep: 0.09, strongEnd: 0.25, softAlpha: 0.14, washAlpha: 0.07,
    ground: { l: 0.875, share: 0.75, most: 0.085, alpha: 0.42 },
  },
};

/** The inks set on the accent, in the order they are tried: dotab's own, white, and black, one of which always reads. */
const ON_ACCENT = [DEFAULT_SETTINGS.theme.dark.on, '#ffffff', '#000000'].map(known);

const TEXT = 4.5;
const MARK = 3;

const reads = (ink: Colour, grounds: readonly Colour[], least: number) => grounds.every((ground) => contrast(ink, ground) >= least);

/** The first colour that holds, going from `from` towards white (1) or black (-1). */
function settle(from: Lch, towards: 1 | -1, holds: (colour: Colour) => boolean): Colour {
  for (let l = Math.min(1, Math.max(0, from.l)); l >= 0 && l <= 1; l += towards * 0.005) {
    const colour = fromLch({ ...from, l });
    if (holds(colour)) return colour;
  }
  return fromLch({ ...from, l: towards === 1 ? 1 : 0 });
}

/** A tint at the opacity asked, or the first below it that holds. */
function thin(colour: Colour, alpha: number, holds: (tint: Colour) => boolean): Colour {
  for (let hundredths = Math.round(alpha * 100); hundredths > 0; hundredths -= 1) {
    const tint = { ...colour, alpha: hundredths / 100 };
    if (holds(tint)) return tint;
  }
  return { ...colour, alpha: 0 };
}

/** The grounds of a window's heading: plain and focused, then the tab in front on each. */
function headingsOf(rule: Rule, wash: Colour, soft: Colour): readonly [Colour, Colour, Colour, Colour] {
  const focused = layOver(wash, rule.raised);
  return [rule.raised, focused, layOver(soft, rule.raised), layOver(soft, focused)];
}

/* ── Reading ───────────────────────────────────────────────────────────────────────────────── */

/** What the reading has to say of the file: its problems, and the colours it moved. */
interface Tell {
  (path: string, message: string): void;
  readonly moved: (given: Given, theme: ThemeName, to: Colour) => void;
}
type Fields = Readonly<Record<string, unknown>>;

const COLOUR_FORMS = 'a colour (#rrggbb, #rgb or rgb(…))';
const TINT_FORMS = 'a colour (#rrggbb, #rrggbbaa or rgba(…))';

/** The forms of an opaque colour alone, of all those `parseColour` reads. */
const OPAQUE = /^(#(.{3}|.{6})|rgb\([^,]*,[^,]*,[^,]*\))$/;
const opaqueColour = (value: unknown): Colour | null => (typeof value === 'string' && OPAQUE.test(value) ? parseColour(value) : null);

const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

/** An object's fields, each one that is no setting told; `null`, told, for what is no object. */
function fieldsOf(value: unknown, path: string, names: readonly string[], tell: Tell): Fields | null {
  if (!isFields(value)) {
    tell(path, 'is not an object: left out');
    return null;
  }
  for (const name of Object.keys(value)) {
    if (!names.includes(name)) tell(path === '' ? name : `${path}.${name}`, `is no setting (${names.filter((other) => other !== '$schema').join(', ')}): left out`);
  }
  return value;
}

/** What the file gives for one theme: an opaque colour, and the fields beside it. */
interface Given {
  readonly path: string;
  readonly colour: Colour;
  readonly fields: Fields;
}

/** The colour given for each theme; `null` where dotab's own stays. */
function perTheme(value: unknown, path: string, names: readonly string[], tell: Tell): Readonly<Record<ThemeName, Given | null>> {
  const read = (given: unknown, at: string): Given | null => {
    if (typeof given !== 'string' && !isFields(given)) {
      tell(at, `is neither ${COLOUR_FORMS} nor an object that gives one as "colour": dotab's own is used`);
      return null;
    }
    const fields = typeof given === 'string' ? { colour: given } : fieldsOf(given, at, ['colour', ...names], tell)!;
    const colour = opaqueColour(fields.colour);
    if (colour !== null) return { path: at, colour, fields };
    tell(typeof given === 'string' ? at : `${at}.colour`, `is not ${COLOUR_FORMS}: dotab's own is used`);
    return null;
  };
  if (value === undefined) return { dark: null, light: null };
  if (typeof value === 'string') {
    const given = read(value, path);
    return { dark: given, light: given };
  }
  if (!isFields(value)) {
    tell(path, `is neither ${COLOUR_FORMS} nor one for "dark" and one for "light": dotab's own is used`);
    return { dark: null, light: null };
  }
  const fields = fieldsOf(value, path, THEMES, tell)!;
  const one = (theme: ThemeName) => (fields[theme] === undefined ? undefined : read(fields[theme], `${path}.${theme}`));
  const [dark, light] = [one('dark'), one('light')];
  if (dark === undefined && light === undefined) tell(path, 'gives a colour for neither "dark" nor "light": dotab\'s own is used');
  // The other theme's colour alone: what is drawn from it there was given for that theme's grounds.
  const other = (given: Given | null | undefined): Given | null => (given ? { ...given, fields: {} } : null);
  return { dark: dark === undefined ? other(light) : dark, light: light === undefined ? other(dark) : light };
}

/** A derived colour given outright, when it is a colour and holds; else, told, `null`. */
function outright(given: Given, name: string, translucent: boolean, tell: Tell, holds: (colour: Colour) => boolean): Colour | null {
  const value = given.fields[name];
  if (value === undefined) return null;
  const colour = translucent ? parseColour(value) : opaqueColour(value);
  const problem = colour === null
    ? `is not ${translucent ? TINT_FORMS : COLOUR_FORMS}`
    : holds(colour) ? null : 'does not keep what is drawn with it readable';
  if (problem === null) return colour;
  tell(`${given.path}.${name}`, `${problem}: one is derived from the colour`);
  return null;
}

/** The accent's family in one theme, from the colour given for it. */
function accentFamily(theme: ThemeName, given: Given | null, tell: Tell): AccentColours {
  const own = DEFAULT_SETTINGS.theme[theme];
  if (given === null) return own;
  const rule = RULES[theme];
  const isOwn = formatColour(given.colour) === own.accent;

  const standsOut = (colour: Colour) => reads(colour, rule.surfaces, MARK);
  const accent = standsOut(given.colour) ? given.colour : settle(toLch(given.colour), rule.away, standsOut);
  tell.moved(given, theme, accent);

  const washHolds = (wash: Colour) => {
    const heading = [layOver(wash, rule.raised)];
    return reads(rule.muted, heading, TEXT) && reads(rule.faint, heading, TEXT) && reads(accent, heading, MARK) && reads(rule.danger, heading, MARK);
  };
  const wash = outright(given, 'wash', true, tell, washHolds) ?? thin(accent, rule.washAlpha, washHolds);

  const softHolds = (soft: Colour) => {
    const fronts = headingsOf(rule, wash, soft).slice(2);
    return reads(rule.text, fronts, TEXT) && reads(rule.danger, fronts, MARK);
  };
  const soft = outright(given, 'soft', true, tell, softHolds) ?? thin(accent, rule.softAlpha, softHolds);

  // Text on every surface, on a heading, and on the soft tint over any of them: a program's chip.
  const headings = headingsOf(rule, wash, soft);
  const grounds = [...rule.surfaces, ...headings, ...rule.surfaces.map((surface) => layOver(soft, surface))];
  const strongHolds = (strong: Colour) => reads(strong, grounds, TEXT);
  const lch = toLch(accent);
  const further = lch.l + rule.away * Math.min(rule.strongStep, Math.max(0, rule.away * (rule.strongEnd - lch.l)));
  const strong = outright(given, 'strong', false, tell, strongHolds)
    ?? (isOwn && reads(known(own.strong), rule.surfaces, TEXT) && reads(known(own.strong), headings, MARK) ? known(own.strong) : settle({ ...lch, l: further }, rule.away, strongHolds));

  const onHolds = (on: Colour) => contrast(on, accent) >= TEXT;
  const on = outright(given, 'on', false, tell, onHolds) ?? ON_ACCENT.find(onHolds)!;

  return { accent: formatColour(accent), strong: formatColour(strong), soft: formatColour(soft), wash: formatColour(wash), on: formatColour(on) };
}

/** A group's line and ground in one theme, from the colour given for it or dotab's own of its place. */
function groupColours(theme: ThemeName, given: Given | null, own: LinkGroupColours, accent: AccentColours, sign: LinkSign, tell: Tell): LinkGroupColours {
  const rule = RULES[theme];
  const headings = headingsOf(rule, known(accent.wash), known(accent.soft));
  const strong = known(accent.strong);
  const groundHolds = (tint: Colour) => headings.slice(0, 2).every((heading) => {
    const behind = layOver(tint, heading);
    const front = layOver(tint, behind);
    return contrast(rule.muted, behind) >= TEXT && contrast(rule.text, front) >= TEXT
      && [rule.danger, strong].every((mark) => reads(mark, [behind, front], MARK));
  });

  const colour = given?.colour ?? known(own.line);
  // One of dotab's own colours, wherever in the palette it stands, keeps the ground picked for it.
  const picked = DEFAULT_SETTINGS.linkGroups.palette.map((entry) => entry[theme]).find((entry) => entry.line === formatColour(colour));
  const { l, share, most, alpha } = rule.ground;
  const { c, h } = toLch(colour);
  const derive = () => {
    if (picked !== undefined && groundHolds(known(picked.ground))) return known(picked.ground);
    // Paler on a light heading, darker on a dark one, until every ink reads on it.
    const tint = settle({ l, c: Math.min(c * share, most), h }, rule.away === 1 ? -1 : 1, (solid) => groundHolds({ ...solid, alpha }));
    return { ...tint, alpha };
  };
  const ground = (given === null ? null : outright(given, 'ground', true, tell, groundHolds)) ?? derive();

  // The line stands on the group's own ground, behind and in front; the dot on any tab's.
  const under = sign === 'dot' ? headings : headings.slice(0, 2).flatMap((heading) => {
    const behind = layOver(ground, heading);
    return [heading, behind, layOver(ground, behind)];
  });
  const lineHolds = (line: Colour) => reads(line, under, MARK);
  const outrightLine = given === null ? null : outright(given, 'line', false, tell, lineHolds);
  const line = outrightLine ?? (lineHolds(colour) ? colour : settle(toLch(colour), rule.away, lineHolds));
  if (given !== null && outrightLine === null) tell.moved(given, theme, line);
  return { line: formatColour(line), ground: formatColour(ground) };
}

const LANGUAGE_TAG = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i;
const isName = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

/** An entry's name: one, or one per language; `null` for the label set's own. */
function nameOfEntry(value: unknown, path: string, tell: Tell): LinkGroupSetting['name'] {
  if (value === undefined) return null;
  if (isName(value)) return value.trim();
  if (!isFields(value)) {
    tell(path, "is neither a name nor names by language: dotab's own is used");
    return null;
  }
  const names: [string, string][] = [];
  for (const [tag, name] of Object.entries(value)) {
    if (LANGUAGE_TAG.test(tag) && isName(name)) names.push([tag.toLowerCase(), name.trim()]);
    else tell(`${path}.${tag}`, LANGUAGE_TAG.test(tag) ? 'is not a name: left out' : 'is no language tag (en, ko, pt-BR): left out');
  }
  if (names.length > 0) return Object.fromEntries(names);
  tell(path, "gives no name: dotab's own is used");
  return null;
}

/**
 * The settings of a file as dotab uses them, and every entry of it that could not be used. Takes
 * anything: `undefined` is dotab's own look with no problem to tell, and nothing makes it throw.
 *
 * What is left out is dotab's own, and so is what cannot be used, that entry alone; an entry of the
 * palette falls back to dotab's own of the same place. A palette holds one to eight entries, and
 * is as long as it is: with three, the fourth group takes the first entry's colour and is named
 * after it with a number.
 *
 * `moved` lists the colours of the file that are drawn lighter or darker than they were given: no
 * problem, but not what the file says.
 *
 * `own` is the label set's names (`linkGroupNames`), which the entries without a name take: one of them
 * that another entry has too is told as any shared name is. The English ones are always looked at.
 */
export function readSettings(input: unknown, own: readonly string[] = LINK_GROUP_PALETTE): { readonly settings: DotabSettings; readonly problems: readonly SettingsProblem[]; readonly moved: readonly MovedColour[] } {
  const problems: SettingsProblem[] = [];
  const moved: MovedColour[] = [];
  const tell: Tell = Object.assign((path: string, message: string) => void problems.push({ path, message }), {
    moved: (given: Given, theme: ThemeName, to: Colour) => {
      const [from, drawn] = [formatColour(given.colour), formatColour(to)];
      if (from !== drawn) moved.push({ path: given.path, theme, from, to: drawn });
    },
  });
  if (input === undefined) return { settings: DEFAULT_SETTINGS, problems, moved };

  const section = (from: Fields | null, name: string, names: readonly string[]): Fields | null =>
    (from?.[name] === undefined ? null : fieldsOf(from[name], name, names, tell));
  const file = fieldsOf(input, '', ['$schema', 'theme', 'linkGroups'], tell);
  if (file?.$schema !== undefined && typeof file.$schema !== 'string') tell('$schema', 'is not a text: left out');
  const themeFields = section(file, 'theme', ['accent']);
  const groupFields = section(file, 'linkGroups', ['sign', 'palette']);

  const accents = perTheme(themeFields?.accent, 'theme.accent', ['strong', 'soft', 'wash', 'on'], tell);
  const theme = { dark: accentFamily('dark', accents.dark, tell), light: accentFamily('light', accents.light, tell) };

  let { sign } = DEFAULT_SETTINGS.linkGroups;
  const givenSign = groupFields?.sign;
  if (givenSign === 'tab' || givenSign === 'dot') sign = givenSign;
  else if (givenSign !== undefined) tell('linkGroups.sign', `is neither "tab" nor "dot": "${sign}" is used`);

  const picked = DEFAULT_SETTINGS.linkGroups.palette;
  let entries: readonly unknown[] = picked.map(() => ({}));
  const listed = groupFields?.palette;
  if (Array.isArray(listed) && listed.length > 0) {
    // A copy with no holes: a list built in script may have them.
    entries = Array.from(listed.slice(0, MOST_ENTRIES));
    if (listed.length > MOST_ENTRIES) tell(`linkGroups.palette[${MOST_ENTRIES}]`, `a palette holds ${MOST_ENTRIES} entries at most: this and what follows is left out`);
  } else if (listed !== undefined) tell('linkGroups.palette', "is not a list of one entry or more: dotab's own is used");

  const palette = entries.map((entry, index): LinkGroupSetting => {
    const path = `linkGroups.palette[${index}]`;
    const fields = fieldsOf(entry, path, ['name', 'colour'], tell);
    const colours = perTheme(fields?.colour, `${path}.colour`, ['line', 'ground'], tell);
    const drawn = (name: ThemeName) => groupColours(name, colours[name], picked[index]![name], theme[name], sign, tell);
    return { name: nameOfEntry(fields?.name, `${path}.name`, tell), dark: drawn('dark'), light: drawn('light') };
  });
  const settings: DotabSettings = { theme, linkGroups: { sign, palette } };
  const languages = new Set(['en', ...palette.flatMap(({ name }) => (typeof name === 'object' && name !== null ? Object.keys(name) : []))]);
  const spoken = [LINK_GROUP_PALETTE, own].flatMap((names) => [...languages].map((language) => linkGroupNamesFor(settings, language, names)));
  for (const index of palette.keys()) {
    const twice = spoken.find((names) => names.indexOf(names[index]!) < index);
    if (twice !== undefined) tell(`linkGroups.palette[${index}].name`, `is "${twice[index]}" as that of palette[${twice.indexOf(twice[index]!)}] is: a group of this entry is given a number`);
  }
  return { settings, problems, moved };
}

/* ── What is made of them ──────────────────────────────────────────────────────────────────── */

/**
 * The names new link groups are given (`palette` of `createLinkGroupWithTab`), one for each entry, in
 * `language` (a tag as a page gives it, `ko` or `ko-KR`). An entry named in other languages alone
 * gives its English name, else its first; one with no name of its own takes the label set's, `own`.
 */
export function linkGroupNamesFor(settings: DotabSettings, language: string, own: readonly string[] = LINK_GROUP_PALETTE): readonly string[] {
  const tag = language.toLowerCase().replaceAll('_', '-');
  const names = own.length === LINK_GROUP_PALETTE.length ? own : LINK_GROUP_PALETTE;
  return settings.linkGroups.palette.map(({ name }, index) => {
    if (name === null) return names[index]!;
    if (typeof name === 'string') return name;
    const spoken = [tag, tag.split('-')[0]!, 'en'].find((candidate) => Object.hasOwn(name, candidate));
    return spoken === undefined ? Object.values(name)[0]! : name[spoken]!;
  });
}

/**
 * The custom properties the settings are drawn through, by name: `--dotab-dark-accent`,
 * `--dotab-light-link-3-soft` and so on, one of each kind per theme, which the tokens of
 * `tokens.css` read. `applySettings` sets them; a program that builds its own stylesheet may write
 * them into a `:root` block instead.
 */
export function settingsProperties(settings: DotabSettings): Readonly<Record<string, string>> {
  const properties: Record<string, string> = {};
  for (const theme of THEMES) {
    const { accent, strong, soft, wash, on } = settings.theme[theme];
    const set = (name: string, value: string) => {
      properties[`--dotab-${theme}-${name}`] = value;
    };
    set('accent', accent);
    set('accent-strong', strong);
    set('accent-soft', soft);
    set('accent-wash', wash);
    set('on-accent', on);
    for (const [index, entry] of settings.linkGroups.palette.entries()) {
      set(`link-${index}`, entry[theme].line);
      set(`link-${index}-soft`, entry[theme].ground);
    }
  }
  return properties;
}
