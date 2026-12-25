/**
 * The settings of a program's file: what is left out is dotab's own look exactly, what cannot be
 * used costs that entry alone and is told, and whatever colour is given, every ink reads on every
 * ground that is drawn from it. The colours are held against the surfaces and inks of the sheet.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { contrast, formatColour, fromLch, layOver, parseColour, toLch, type Colour } from '../src/core/colour.ts';
import { DEFAULT_SETTINGS, linkGroupNamesFor, readSettings, settingsProperties, type DotabSettings } from '../src/core/settings.ts';
import { DOTAB_LOCALES, labelsFor } from '../src/locales/index.ts';
import { applySettings } from '../src/settings.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path: string): string => readFileSync(join(root, path), 'utf8');
const example: unknown = JSON.parse(read('dotab.config.example.json'));
const sheet = read('src/styles/tokens.css').replace(/\/\*[\s\S]*?\*\//g, '');

const THEMES = ['dark', 'light'] as const;
type ThemeName = (typeof THEMES)[number];

/** The declarations of the block of each theme, and of paper. */
const blockAt = (head: string): Map<string, string> => {
  const at = sheet.indexOf(head);
  const body = sheet.slice(sheet.indexOf('{', at) + 1, sheet.indexOf('}', at));
  return new Map([...body.matchAll(/(--dotab-[a-z0-9-]+):\s*([^;]+);/g)].map((match) => [match[1]!, match[2]!]));
};
const BLOCKS = { dark: blockAt(':root {'), light: blockAt(':root[data-theme="light"] {'), paper: blockAt(':root[data-theme] {') };

const colour = (value: string): Colour => {
  const parsed = parseColour(value);
  assert.ok(parsed, `${value} is a colour`);
  return parsed;
};
const token = (theme: ThemeName, name: string): Colour => colour((BLOCKS[theme].get(name) ?? BLOCKS.dark.get(name))!);
const problemsOf = (input: unknown) => readSettings(input).problems.map((problem) => problem.path);
const entry = (settings: DotabSettings, index: number) => settings.linkGroups.palette[index]!;

describe("dotab's own look", () => {
  test('is what no settings, an empty file and the example file all give, with nothing to tell', () => {
    for (const input of [undefined, {}, { theme: {}, linkGroups: {} }]) assert.deepEqual(readSettings(input), { settings: DEFAULT_SETTINGS, problems: [], moved: [] });
    const { settings, problems } = readSettings(example);
    assert.deepEqual(problems, []);
    assert.deepEqual(settingsProperties(settings), settingsProperties(DEFAULT_SETTINGS));
    assert.equal(settings.linkGroups.sign, 'tab');
  });

  test("the example names the groups as each label set does", () => {
    const { settings } = readSettings(example);
    for (const locale of DOTAB_LOCALES) {
      assert.deepEqual([...linkGroupNamesFor(settings, locale)], [...labelsFor(locale).linkGroupNames], locale);
    }
  });

  test('is what the sheet holds without settings, each token reading the property of its own theme, paper the light one', () => {
    const properties = settingsProperties(DEFAULT_SETTINGS);
    assert.equal(Object.keys(properties).length, 42);
    for (const [name, value] of Object.entries(properties)) {
      const [, theme, rest] = /^--dotab-(dark|light)-(.+)$/.exec(name)!;
      for (const block of theme === 'dark' ? ['dark'] as const : ['light', 'paper'] as const) {
        assert.equal(BLOCKS[block].get(`--dotab-${rest}`), `var(${name}, ${value})`, `${rest} in ${block}`);
      }
    }
    for (const [name, value] of Object.values(BLOCKS).flatMap((block) => [...block])) {
      if (/--dotab-(dark|light)-/.test(value)) assert.match(value, /^var\(--dotab-(dark|light)-[a-z0-9-]+, (#[0-9a-f]{6}|rgba\([\d., ]+\))\)$/, `${name} holds a colour without settings`);
    }
  });
});

describe('reading', () => {
  test('anything at all is read without a throw, as dotab\'s own look with one problem', () => {
    for (const input of [null, 7, 'green', [], true, () => 1]) {
      const { settings, problems } = readSettings(input);
      assert.deepEqual(settings, DEFAULT_SETTINGS);
      assert.equal(problems.length, 1, String(input));
    }
  });

  test('each entry that cannot be used is told by its path, and costs itself alone', () => {
    const input = {
      theme: { accent: { dark: 'greenish', light: '#7c3aed' }, font: 'x' },
      linkGroups: {
        sign: 'circle',
        palette: [
          { name: 7, colour: '#2563eb' },
          { name: 'Two', colour: 'rgb(300, 0, 0)' },
          'Three',
          { name: { en: 'Four', '?': 'x', ko: '' }, colour: { dark: '#3b82f680', light: { ground: '#fff' } } },
          { name: { ko: ' ' }, color: '#fff' },
        ],
      },
      extra: 1,
    };
    const { settings, problems } = readSettings(input);
    assert.deepEqual(problems.map((problem) => problem.path).sort(), [
      'extra', 'linkGroups.palette[0].name', 'linkGroups.palette[1].colour', 'linkGroups.palette[2]',
      'linkGroups.palette[3].colour.dark', 'linkGroups.palette[3].colour.light.colour', 'linkGroups.palette[3].name.?', 'linkGroups.palette[3].name.ko',
      'linkGroups.palette[4].color', 'linkGroups.palette[4].name', 'linkGroups.palette[4].name.ko',
      'linkGroups.sign', 'theme.accent.dark', 'theme.font',
    ].sort());
    for (const problem of problems) assert.ok(problem.message.length > 10);
    assert.deepEqual(settings.theme.dark, DEFAULT_SETTINGS.theme.dark);
    assert.equal(settings.theme.light.accent, '#7c3aed');
    assert.equal(settings.linkGroups.sign, 'tab');
    assert.equal(entry(settings, 0).name, null);
    assert.equal(entry(settings, 0).light.line, '#2563eb');
    assert.equal(entry(settings, 1).name, 'Two');
    for (const index of [1, 2, 3, 4]) assert.deepEqual(entry(settings, index).dark, entry(DEFAULT_SETTINGS, index).dark, `entry ${index}`);
    assert.deepEqual(entry(settings, 3).name, { en: 'Four' });
  });

  test("a name two entries share, in any language or by dotab's own, is told and keeps both entries", () => {
    const told = (palette: unknown[]) => problemsOf({ linkGroups: { palette } });
    assert.deepEqual(told([{ name: 'Red' }, { name: 'Red' }, { name: 'Blue' }]), ['linkGroups.palette[1].name']);
    assert.deepEqual(told([{ name: 'Violet' }, { colour: '#2f9e4f' }, { colour: '#2563eb' }]), ['linkGroups.palette[2].name']);
    assert.deepEqual(told([{ name: { en: 'Red', ko: '팀' } }, { name: { en: 'Blue', ko: '팀' } }]), ['linkGroups.palette[1].name']);
    assert.deepEqual(told([{ name: { en: 'Red' } }, { name: { en: 'Blue' } }, {}]), []);
    const korean = { linkGroups: { palette: [{ name: { en: 'Order', ko: '보라' } }, {}, {}] } };
    assert.deepEqual(problemsOf(korean), []);
    const { problems } = readSettings(korean, labelsFor('ko').linkGroupNames);
    assert.deepEqual(problems.map(({ path }) => path), ['linkGroups.palette[2].name'], "a label set's own name counts");
    assert.match(problems[0]!.message, /보라/);
    assert.equal(readSettings({ linkGroups: { palette: [{ name: 'Red' }, { name: 'Red' }] } }).settings.linkGroups.palette.length, 2);
  });

  test('a colour of the file drawn otherwise than given is listed apart from the problems, with its place and theme', () => {
    const { problems, moved, settings } = readSettings({ theme: { accent: '#ffd400' }, linkGroups: { palette: [{ colour: { dark: '#60a5fa', light: '#fca5a5' } }, { colour: { light: { colour: '#fca5a5', line: '#b42318' } } }, {}] } });
    assert.deepEqual(problems, []);
    assert.deepEqual(moved.map(({ path, theme, from }) => [path, theme, from]), [['theme.accent', 'light', '#ffd400'], ['linkGroups.palette[0].colour.light', 'light', '#fca5a5']]);
    assert.deepEqual(moved.map(({ to }) => to), [settings.theme.light.accent, entry(settings, 0).light.line]);
    assert.equal(entry(settings, 1).light.line, '#b42318', 'a line given outright is drawn, and the colour behind it moves nothing');
    assert.deepEqual(readSettings(example).moved, []);
    assert.deepEqual(readSettings({ theme: { accent: '#7c3aed' } }).moved, [], "dotab's own are not the file's");
  });

  test('what is no colour is told as that, whatever it is; a long one is refused at once, and a list with holes is read', () => {
    for (const value of [123456, null, true, ['#fff']]) {
      const { problems } = readSettings({ theme: { accent: value }, linkGroups: { palette: [{ colour: { dark: value } }] } });
      assert.deepEqual(problems.map(({ path }) => path), ['theme.accent', 'linkGroups.palette[0].colour.dark']);
      for (const { message } of problems) assert.match(message, /^is neither a colour \(#rrggbb/);
    }
    for (const value of ['rgba(1, 2, 3, 1.5)', 'rgba(1, 2, 3, 2)', 'rgb(256, 0, 0)', ' #fff', `rgba(1,1,1,${'1'.repeat(200_000)}x`, `rgba(1,1,1,0.${'1'.repeat(100)})`]) {
      const from = performance.now();
      assert.equal(parseColour(value), null, value.slice(0, 40));
      assert.ok(performance.now() - from < 50, 'at once');
    }
    const holed: unknown[] = [];
    holed[1] = { name: 'Second' };
    const { settings, problems } = readSettings({ linkGroups: { palette: holed } });
    assert.deepEqual(problems.map(({ path }) => path), ['linkGroups.palette[0]']);
    assert.equal(Object.keys(settingsProperties(settings)).length, 18);
  });

  test('a palette is as long as it is, up to eight; an empty one is none', () => {
    const list = (count: number) => ({ linkGroups: { palette: Array.from({ length: count }, (_, index) => ({ name: `N${index}` })) } });
    for (const count of [1, 3, 8]) {
      const { settings, problems } = readSettings(list(count));
      assert.equal(settings.linkGroups.palette.length, count);
      assert.deepEqual(problems, []);
    }
    assert.equal(readSettings(list(10)).settings.linkGroups.palette.length, 8);
    assert.deepEqual(problemsOf(list(10)), ['linkGroups.palette[8]']);
    assert.equal(readSettings(list(0)).settings.linkGroups.palette.length, 8);
    assert.deepEqual(problemsOf(list(0)), ['linkGroups.palette']);
  });

  test("a theme left out takes the other's colour, moved for its own grounds; what was derived for the other is not taken over", () => {
    const { settings, problems } = readSettings({ theme: { accent: { dark: { colour: '#ffd400', strong: '#ffe680' } } } });
    assert.deepEqual(problems, []);
    assert.equal(settings.theme.dark.accent, '#ffd400');
    assert.equal(settings.theme.dark.strong, '#ffe680');
    assert.notEqual(settings.theme.light.accent, DEFAULT_SETTINGS.theme.light.accent);
    assert.notEqual(settings.theme.light.strong, '#ffe680');
    assert.ok(Math.abs(toLch(colour(settings.theme.light.accent)).h - toLch(colour('#ffd400')).h) < 6, 'the hue is kept');
  });

  test('a derived colour given outright is taken where everything reads with it, and refused where not', () => {
    const good = readSettings({ linkGroups: { palette: [{ colour: { light: { colour: '#e11d48', ground: '#ffe4e6' }, dark: '#e11d48' } }] }, theme: { accent: { dark: { colour: '#60a5fa', on: '#000', soft: '#60a5fa20' } } } });
    assert.deepEqual(good.problems, []);
    assert.equal(entry(good.settings, 0).light.ground, '#ffe4e6');
    assert.equal(good.settings.theme.dark.on, '#000000');
    assert.equal(good.settings.theme.dark.soft, 'rgba(96, 165, 250, 0.125)');
    const bad = { linkGroups: { palette: [{ colour: { light: { colour: '#e11d48', ground: '#881337', line: '#fecdd3' } } }] }, theme: { accent: { dark: { colour: '#60a5fa', on: '#fff', strong: '#1e3a8a', soft: '#fff', wash: '#fff' } } } };
    assert.deepEqual(problemsOf(bad).sort(), ['linkGroups.palette[0].colour.light.ground', 'linkGroups.palette[0].colour.light.line', 'theme.accent.dark.on', 'theme.accent.dark.soft', 'theme.accent.dark.strong', 'theme.accent.dark.wash']);
    assert.deepEqual(readSettings(bad).settings.theme.dark, readSettings({ theme: { accent: { dark: '#60a5fa' } } }).settings.theme.dark);
  });

  test("a group's name is the language's, then English, then the first given; without one the label set's; every other name comes after it", () => {
    const { settings } = readSettings({ linkGroups: { palette: [{ name: { ko: '빨강', EN: 'Red' } }, { name: { ko: '파랑' } }, { name: 'Team' }, {}] } });
    const first = (language: string, own?: readonly string[]) => [...linkGroupNamesFor(settings, language, own)];
    assert.deepEqual(first('ko_KR', labelsFor('ko').linkGroupNames), ['빨강', '파랑', 'Team', '연두']);
    assert.deepEqual(first('vi'), ['Red', '파랑', 'Team', 'Lime']);
    assert.deepEqual(first(''), ['Red', '파랑', 'Team', 'Lime']);
  });
});

describe('the schema', () => {
  type Schema = Readonly<Record<string, unknown>>;
  const schema = JSON.parse(read('dotab.config.schema.json')) as Schema;
  /** The keywords the schema uses, and no others: enough to hold it against the reader. */
  function valid(value: unknown, by: Schema): boolean {
    const known = new Set(['$schema', 'title', 'description', '$defs', '$ref', 'anyOf', 'enum', 'type', 'pattern', 'properties', 'patternProperties', 'additionalProperties', 'required', 'minProperties', 'items', 'minItems', 'maxItems', 'maxLength']);
    for (const key of Object.keys(by)) assert.ok(known.has(key), `the keyword ${key}`);
    if (typeof by.$ref === 'string' && !valid(value, (schema.$defs as Record<string, Schema>)[by.$ref.replace('#/$defs/', '')]!)) return false;
    if (Array.isArray(by.anyOf) && !by.anyOf.some((one) => valid(value, one as Schema))) return false;
    if (Array.isArray(by.enum) && !by.enum.includes(value)) return false;
    if (by.type === 'string' && (typeof value !== 'string' || (typeof by.maxLength === 'number' && value.length > by.maxLength) || (typeof by.pattern === 'string' && !new RegExp(by.pattern).test(value)))) return false;
    if (by.type === 'array') {
      if (!Array.isArray(value) || value.length < Number(by.minItems) || value.length > Number(by.maxItems)) return false;
      return value.every((item) => valid(item, by.items as Schema));
    }
    if (by.type !== 'object') return true;
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
    const fields = Object.entries(value);
    const named = (by.properties ?? {}) as Record<string, Schema>;
    const patterns = Object.entries((by.patternProperties ?? {}) as Record<string, Schema>);
    if (fields.length < Number(by.minProperties ?? 0) || ((by.required ?? []) as string[]).some((name) => !Object.hasOwn(value, name))) return false;
    return fields.every(([name, field]) => {
      const one = Object.hasOwn(named, name) ? named[name] : patterns.find(([pattern]) => new RegExp(pattern).test(name))?.[1];
      return one !== undefined && valid(field, one);
    });
  }

  test('takes each written colour and each shape that the reader takes, and no other; what hangs on the colours and the names themselves the reader alone tells', () => {
    const written = ['#fff', '#FFF', '#ffff', '#abcdef', '#abcdefff', '#abcde', ' #fff ', '#ggg', 'fff', 'red', 'transparent', '',
      ...['0', '7', '07', '007', '99', '199', '249', '255', '256', '300', '-1', '1.5', ''].map((channel) => `rgb(${channel}, 0, 0)`),
      'RGB(1, 2, 3)', 'rgb( 1 , 2,3 )', 'rgb(1, 2, 3, 1)', 'rgba(1, 2, 3)', ...['0', '1', '1.0', '1.5', '0.5', '.5', '5', '0.', '00.5', '1e-1'].map((alpha) => `rgba(1, 2, 3, ${alpha})`),
      `rgb(1, 2, 3${' '.repeat(80)})`, 7, null, [], {}];
    let taken = 0;
    for (const value of written) {
      const places: unknown[] = [
        { theme: { accent: value } }, { theme: { accent: { dark: value } } }, { theme: { accent: { light: { colour: value } } } },
        { theme: { accent: { dark: { colour: '#60a5fa', soft: value } } } }, { theme: { accent: { dark: { colour: '#60a5fa', strong: value } } } },
        { linkGroups: { palette: [{ colour: value }] } }, { linkGroups: { palette: [{ colour: { dark: { colour: '#60a5fa', ground: value } } }] } },
        { linkGroups: { palette: [{ colour: { dark: { colour: '#60a5fa', line: value } } }] } }, { linkGroups: { palette: [{ name: value }] } }, { $schema: value },
      ];
      for (const input of places) {
        // "Readable" and "the same name" are no matter of form.
        const told = readSettings(input).problems.filter(({ message }) => !message.startsWith('does not keep') && !message.startsWith('is "'));
        assert.equal(valid(input, schema), told.length === 0, `${JSON.stringify(input).slice(0, 120)}: ${JSON.stringify(told)}`);
        if (told.length === 0) taken += 1;
      }
    }
    assert.ok(taken > 60, `${taken} taken`);
  });

  test('takes the example, and refuses what the reader tells of', () => {
    const one = (value: unknown) => ({ linkGroups: { palette: [{ colour: value }] } });
    const good = [example, {}, { theme: { accent: '#abc' } }, { theme: { accent: { dark: { colour: 'rgb(1, 2, 3)' } } } }, { linkGroups: { sign: 'dot' } },
      { linkGroups: { palette: [{ name: 'A' }, { name: { 'pt-BR': 'B' } }, {}] } }, one('#123456'), one({ light: { colour: '#e11d48', ground: 'rgba(255, 228, 230, 0.5)' } })];
    for (const input of good) assert.deepEqual([valid(input, schema), problemsOf(input)], [true, []], JSON.stringify(input));
    const bad = [null, [], { them: {} }, { theme: { accent: 'green' } }, { theme: { accent: 4 } }, { theme: { accent: { dark: { strong: '#fff' } } } }, { linkGroups: { sign: 'circle' } },
      { linkGroups: { palette: [] } }, { linkGroups: { palette: Array(9).fill({}) } }, { linkGroups: { palette: [{ name: '' }] } }, { linkGroups: { palette: [{ name: { '?': 'x' } }] } },
      one('#12345'), one('#12345678'), one({ dark: { colour: '#123456', tint: '#fff' } }), one({ dusk: '#123456' })];
    for (const input of bad) assert.deepEqual([valid(input, schema), problemsOf(input).length > 0], [false, true], JSON.stringify(input));
  });
});

describe('whatever colour is given', () => {
  /** Every hue at every lightness, faint to as strong as a screen shows, and the corners of the cube. */
  const given: string[] = ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff'];
  for (let l = 0.05; l < 1; l += 0.1) for (let h = 0; h < 360; h += 15) for (const c of [0.03, 0.1, 0.4]) given.push(formatColour(fromLch({ l, c, h })));

  /** Text at 4.5:1 and marks at 3:1 on everything drawn in one theme; answers how many pairs were held. */
  function hold(settings: DotabSettings, theme: ThemeName, what: string, chips = true): number {
    let pairs = 0;
    const reads = (ink: Colour, ground: Colour, least: number, pair: string) => {
      pairs += 1;
      const seen = contrast(ink, ground);
      assert.ok(seen >= least, `${what}, ${theme}: ${pair}: ${seen.toFixed(2)}:1, under ${least}:1`);
    };
    const accent = settings.theme[theme];
    const [text, muted, faint, danger] = ['text', 'text-muted', 'text-faint', 'danger'].map((name) => token(theme, `--dotab-${name}`)) as [Colour, Colour, Colour, Colour];
    const strong = colour(accent.strong);
    for (const surface of ['bg', 'bg-raised', 'bg-panel', 'bg-panel-muted']) {
      reads(strong, token(theme, `--dotab-${surface}`), 4.5, `the strong accent on ${surface}`);
      reads(colour(accent.accent), token(theme, `--dotab-${surface}`), 3, `the accent on ${surface}`);
      // dotab's own light pair stands at 4.1 on the muted surface: it draws no such text itself.
      if (chips) reads(strong, layOver(colour(accent.soft), token(theme, `--dotab-${surface}`)), 4.5, `the strong accent as text on the soft tint over ${surface}`);
    }
    reads(colour(accent.on), colour(accent.accent), 4.5, 'the ink on the accent');
    const raised = token(theme, '--dotab-bg-raised');
    const focused = layOver(colour(accent.wash), raised);
    reads(colour(accent.accent), focused, 3, "the focused window's line");
    for (const [name, heading] of [['a heading', raised], ["the focused window's heading", focused]] as const) {
      const front = layOver(colour(accent.soft), heading);
      reads(muted, heading, 4.5, `a tab's name on ${name}`);
      reads(faint, heading, 4.5, `a close mark on ${name}`);
      reads(text, front, 4.5, `the tab in front on ${name}`);
      for (const ground of [heading, front]) {
        reads(danger, ground, 3, `a close mark under the pointer on ${name}`);
        reads(strong, ground, chips ? 4.5 : 3, `the strong accent, a line or a text, on ${name}`);
      }
      for (const [index, group] of settings.linkGroups.palette.entries()) {
        const behind = layOver(colour(group[theme].ground), heading);
        const before = layOver(colour(group[theme].ground), behind);
        reads(muted, behind, 4.5, `the name of a tab of group ${index} on ${name}`);
        reads(text, before, 4.5, `the name of the front tab of group ${index} on ${name}`);
        for (const ground of [behind, before]) {
          reads(danger, ground, 3, `a close mark under the pointer, group ${index}, on ${name}`);
          reads(strong, ground, 3, `the line in front, group ${index}, on ${name}`);
        }
        const { sign } = settings.linkGroups;
        for (const ground of sign === 'dot' ? [heading, front] : [behind, before]) reads(colour(group[theme].line), ground, 3, `the ${sign === 'dot' ? 'dot' : 'line'} of group ${index} on ${name}`);
      }
    }
    return pairs;
  }

  test('every ink reads at 4.5:1 and every mark stands at 3:1, in both themes, on the theme\'s grounds and on each group\'s', () => {
    assert.ok(given.length > 700, `${given.length} colours`);
    let pairs = 0;
    for (const [at, accent] of given.entries()) {
      // Each accent with eight groups' colours from all over the list, so that all meet many.
      const palette = Array.from({ length: 8 }, (_, step) => ({ colour: given[(at * 5 + step * 97) % given.length]! }));
      const { settings, problems } = readSettings({ theme: { accent }, linkGroups: { sign: at % 2 === 0 ? 'tab' : 'dot', palette } });
      assert.deepEqual(problems, []);
      for (const theme of THEMES) pairs += hold(settings, theme, `accent ${accent}, groups ${palette.map((group) => group.colour).join(' ')}`);
      const beside = readSettings({ theme: { accent } }).settings;
      for (const theme of THEMES) pairs += hold(beside, theme, `accent ${accent}, dotab's own groups`);
      const dotsBeside = readSettings({ theme: { accent }, linkGroups: { sign: 'dot' } }).settings;
      for (const theme of THEMES) pairs += hold(dotsBeside, theme, `accent ${accent}, dotab's own as dots`);
    }
    assert.ok(pairs > 100_000, `${pairs} pairs held`);
    const dots = readSettings({ linkGroups: { sign: 'dot' } }).settings;
    for (const theme of THEMES) {
      hold(DEFAULT_SETTINGS, theme, "dotab's own", false);
      hold(dots, theme, "dotab's own as dots", false);
    }
  });

  test('a colour that stands out is drawn as given, and its hue is kept in what is derived from it', () => {
    const red = { dark: '#f04a5a', light: '#e11d48' };
    const { settings } = readSettings({ theme: { accent: { dark: '#60a5fa', light: '#2563eb' } }, linkGroups: { sign: 'dot', palette: [{ colour: red }] } });
    assert.equal(settings.theme.dark.accent, '#60a5fa');
    assert.equal(settings.theme.light.accent, '#2563eb');
    const hue = (value: string) => toLch({ ...colour(value), alpha: 1 }).h;
    for (const theme of THEMES) {
      assert.equal(entry(settings, 0)[theme].line, red[theme]);
      assert.ok(Math.abs(hue(entry(settings, 0)[theme].ground) - hue(red[theme])) < 6, theme);
      assert.ok(Math.abs(hue(settings.theme[theme].strong) - hue(settings.theme[theme].accent)) < 6, theme);
      assert.notEqual(settings.theme[theme].strong, settings.theme[theme].accent);
    }
  });

  test('what is drawn on a heading of its own given outright is moved for it: the strong accent, and a ground picked for another', () => {
    let taken = 0;
    // The palest and the darkest washes the inks of a heading allow, one after another.
    for (const [theme, washes] of [['dark', ['#1f1a10', '#10201c', '#1c1c1c', '#241010']], ['light', ['#e8e8e8', '#ffe9d6', '#dff0ff', '#f3e2ff']]] as const) {
      for (const wash of washes) {
        for (const accent of ['#808080', '#7c3aed', '#0e8f84', '#55cfc4', '#c2410c']) {
          const { settings } = readSettings({ theme: { accent: { [theme]: { colour: accent, wash } } } });
          if (settings.theme[theme].wash === wash) taken += 1;
          hold(settings, theme, `accent ${accent} with the wash ${wash}`);
        }
      }
    }
    assert.ok(taken >= 15, `${taken} of 40 washes taken as given`);
  });

  test("the rule gives dotab's own grounds within a shade: a colour one step beside each of the eight gets nearly its ground", () => {
    for (const theme of THEMES) {
      for (const own of DEFAULT_SETTINGS.linkGroups.palette) {
        const { rgb } = colour(own[theme].line);
        const beside = formatColour({ rgb: [rgb[0], rgb[1], rgb[2] + 1], alpha: 1 });
        const drawn = colour(entry(readSettings({ linkGroups: { palette: [{ colour: beside }] } }).settings, 0)[theme].ground);
        const picked = colour(own[theme].ground);
        assert.equal(drawn.alpha, picked.alpha);
        const line = colour(entry(readSettings({ linkGroups: { palette: [{ colour: beside }] } }).settings, 0)[theme].line);
        for (const at of [0, 1, 2]) assert.ok(Math.abs(line.rgb[at]! - rgb[at]!) <= 1, `${theme}: the line of ${beside} is ${formatColour(line)}`);
        for (const at of [0, 1, 2]) assert.ok(Math.abs(drawn.rgb[at]! - picked.rgb[at]!) <= 8, `${theme} ${own[theme].line}: ${formatColour(drawn)} beside ${own[theme].ground}`);
      }
    }
  });
});

describe('on the page', () => {
  /** As much of an element as `applySettings` touches. */
  function element() {
    const held = new Map<string, string>();
    const root = {
      style: { setProperty: (name: string, value: string) => held.set(name, value), removeProperty: (name: string) => held.delete(name) },
      getAttribute: () => (held.size === 0 ? '' : 'set'),
      removeAttribute: () => undefined,
    };
    return { held, root: root as unknown as HTMLElement };
  }
  const drawn = (held: Map<string, string>) => Object.fromEntries(held);
  const settingsOf = (accent: string, count: number) => readSettings({ theme: { accent }, linkGroups: { palette: Array.from({ length: count }, () => ({ colour: accent })) } }).settings;

  test('the latest applied is drawn, the one before it again when that is taken away, and nothing when all are', () => {
    const { held, root } = element();
    const [one, two] = [settingsOf('#7c3aed', 8), settingsOf('#e11d48', 2)];
    const first = applySettings(one, root);
    assert.deepEqual(drawn(held), settingsProperties(one));
    const second = applySettings(two, root);
    assert.deepEqual(drawn(held), settingsProperties(two), 'and nothing left of the longer palette');
    second();
    second();
    assert.deepEqual(drawn(held), settingsProperties(one));
    const third = applySettings(two, root);
    first();
    assert.deepEqual(drawn(held), settingsProperties(two), 'one below taken away changes nothing drawn');
    third();
    assert.equal(held.size, 0);
  });
});
