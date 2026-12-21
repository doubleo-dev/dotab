/**
 * The colours are held to their contrast, computed from the tokens themselves (WCAG 2.2: the
 * relative luminance of sRGB, no rounding), so that no later change of a token can fall below it.
 * Text reads at 4.5:1 on every ground it is drawn on; a mark that is not text (a close mark, a
 * window control, the divider's grip, a field's edge, the line of what is in front) at 3:1.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sheet = readFileSync(join(root, 'src', 'styles', 'tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the first block whose head is exactly `head`. */
function block(head: string): Map<string, string> {
  const at = sheet.indexOf(`${head} {`);
  assert.notEqual(at, -1, `${head} is in the sheet`);
  const body = sheet.slice(sheet.indexOf('{', at) + 1, sheet.indexOf('}', at));
  const declarations = new Map<string, string>();
  for (const line of body.split(';')) {
    const colon = line.indexOf(':');
    if (colon > 0) declarations.set(line.slice(0, colon).trim(), line.slice(colon + 1).trim().replace(/\s+/g, ' '));
  }
  return declarations;
}

const dark = block(':root');
const light = new Map([...dark, ...block(':root[data-theme="light"]')]);

/** A colour as red, green and blue from 0 to 255, and its opacity. */
interface Colour {
  readonly rgb: readonly [number, number, number];
  readonly alpha: number;
}

function parse(value: string): Colour {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) {
    const digits = hex[1]!;
    return { rgb: [0, 2, 4].map((at) => parseInt(digits.slice(at, at + 2), 16)) as unknown as [number, number, number], alpha: 1 };
  }
  const rgba = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(value);
  if (rgba) return { rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])], alpha: Number(rgba[4]) };
  throw new Error(`not a colour this test reads: ${value}`);
}

/** A colour laid over an opaque ground, as the browser composites it. */
function over(colour: Colour, ground: Colour): Colour {
  assert.equal(ground.alpha, 1, 'a ground is opaque');
  const a = colour.alpha;
  return { rgb: colour.rgb.map((channel, at) => channel * a + ground.rgb[at]! * (1 - a)) as unknown as [number, number, number], alpha: 1 };
}

function luminance({ rgb }: Colour): number {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a: Colour, b: Colour): number {
  assert.equal(a.alpha, 1, 'an ink is opaque');
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (lighter + 0.05) / (darker + 0.05);
}

const SURFACES = ['--dotab-bg', '--dotab-bg-raised', '--dotab-bg-panel', '--dotab-bg-panel-muted'];

/** The shell's sheet, comments out: what colours a tab's text is drawn in. */
const shell = readFileSync(join(root, 'src', 'styles', 'shell.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The token a top-level rule of exactly this selector gives `color`, or `null` when it gives none. */
function colourOf(selector: string): string | null {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rule = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(shell);
  const colour = rule === null ? null : /(?:^|;)\s*color:\s*var\((--dotab-[a-z-]+)\)/.exec(rule[1]!);
  return colour === null ? null : colour[1]!;
}

/**
 * The inks a tab's text is drawn in, as the sheet gives them: its label (and the glyph, which
 * takes the label's), and its close mark, behind and in front. A rule of the tab in front that
 * gives no colour leaves the one of every tab.
 */
const STRIP = (() => {
  const label = colourOf('.dotab-tab-strip__select');
  const close = colourOf('.dotab-tab-strip__close');
  assert.ok(label !== null && close !== null, 'the strip gives its label and its close mark a colour');
  assert.equal(colourOf('.dotab-tab-strip__glyph'), null, 'the glyph takes the label\'s colour');
  return {
    behind: { label, close },
    front: {
      label: colourOf('.dotab-tab-strip__tab--active .dotab-tab-strip__select') ?? label,
      close: colourOf('.dotab-tab-strip__tab--active .dotab-tab-strip__close') ?? close,
    },
  };
})();
const TEXT = ['--dotab-text', '--dotab-text-muted', '--dotab-text-faint', '--dotab-accent-strong'];
const STATES = ['ok', 'warn', 'danger', 'info'];

for (const [theme, tokens] of [['dark', dark], ['light', light]] as const) {
  const colour = (name: string): Colour => {
    const value = tokens.get(name);
    assert.ok(value !== undefined, `${name} is defined`);
    return parse(value);
  };
  const raised = colour('--dotab-bg-raised');
  /** The grounds of a window's heading: plain, tinted for the focused window, and under the tab in front. */
  const headings: Record<string, Colour> = {
    'a heading': raised,
    "the focused window's heading": over(colour('--dotab-accent-wash'), raised),
    'the tab in front': over(colour('--dotab-accent-soft'), raised),
    'the tab in front of the focused window': over(colour('--dotab-accent-soft'), over(colour('--dotab-accent-wash'), raised)),
  };
  const fronts = ['the tab in front', 'the tab in front of the focused window'];

  const holds = (ink: string, groundName: string, ground: Colour, least: number) => {
    const seen = ratio(colour(ink), ground);
    assert.ok(seen >= least, `${ink} on ${groundName}: ${seen.toFixed(2)}:1, under ${least}:1`);
  };

  describe(`the ${theme} theme`, () => {
    test('every text colour reads at 4.5:1 on every surface', () => {
      for (const ink of [...TEXT, ...STATES.map((state) => `--dotab-${state}`)]) {
        for (const surface of SURFACES) holds(ink, surface, colour(surface), 4.5);
      }
    });

    test("a heading's labels read at 4.5:1 on its grounds: a tab behind (muted), a label (faint), the tab in front (the main ink)", () => {
      for (const ink of ['--dotab-text', '--dotab-text-muted', '--dotab-text-faint']) {
        for (const [name, ground] of Object.entries(headings)) if (!fronts.includes(name)) holds(ink, name, ground, 4.5);
      }
      for (const name of fronts) holds('--dotab-text', name, headings[name]!, 4.5);
    });

    test("a state's ink reads at 4.5:1 on its own soft ground, laid over every surface: a banner", () => {
      for (const state of STATES) {
        for (const surface of SURFACES) {
          holds(`--dotab-${state}`, `--dotab-${state}-soft over ${surface}`, over(colour(`--dotab-${state}-soft`), colour(surface)), 4.5);
        }
      }
    });

    test('the label set on the accent and on the danger colour reads at 4.5:1: a primary button, the skip link, a destructive confirmation (dotab-button--destructive)', () => {
      holds('--dotab-on-accent', '--dotab-accent', colour('--dotab-accent'), 4.5);
      holds('--dotab-on-danger', '--dotab-danger', colour('--dotab-danger'), 4.5);
    });

    test("a tab's text reads at 4.5:1 in the inks the sheet draws it in: behind, on the heading's grounds; in front, on its composed ground (the soft tint over the heading, focused or not)", () => {
      for (const [name, ground] of Object.entries(headings)) {
        const inks = fronts.includes(name) ? STRIP.front : STRIP.behind;
        holds(inks.label, `${name} (the label and the glyph)`, ground, 4.5);
        holds(inks.close, `${name} (the close mark)`, ground, 4.5);
      }
    });

    test("the close marks and the window controls stand at 3:1 on every ground of a window's heading", () => {
      for (const [name, ground] of Object.entries(headings)) holds('--dotab-text-faint', name, ground, 3);
    });

    test("a field's edge stands at 3:1 on every surface", () => {
      for (const surface of SURFACES) holds('--dotab-border-field', surface, colour(surface), 3);
    });

    test("the divider's grip stands at 3:1 on the divider", () => {
      holds('--dotab-text-faint', '--dotab-border', colour('--dotab-border'), 3);
    });

    test('a toggle of the bar that is on reads at 4.5:1 in the accent\'s ink for text, on its own ground; its edge stands at 3:1 on the bar', () => {
      holds('--dotab-accent-strong', 'a button of the bar (--dotab-bg-panel)', colour('--dotab-bg-panel'), 4.5);
      holds('--dotab-accent', 'the bar (--dotab-bg-raised)', raised, 3);
    });

    test("the focus rings stand at 3:1: a menu's entry on the menu and on its tinted ground, a divider's on the windows beside it", () => {
      holds('--dotab-accent-strong', 'a menu (--dotab-bg-raised)', raised, 3);
      holds('--dotab-accent-strong', "a menu's entry in hand (--dotab-accent-soft over the menu)", over(colour('--dotab-accent-soft'), raised), 3);
      holds('--dotab-accent-strong', 'a window (--dotab-bg-panel)', colour('--dotab-bg-panel'), 3);
      for (const [name, ground] of Object.entries(headings)) holds('--dotab-accent-strong', name, ground, 3);
    });

    test("under the pointer, a close mark (in the danger colour) stands at 3:1 on every ground of a window's heading, and the \"+\" (in the accent) on the heading it stands on, beside the tabs", () => {
      for (const [name, ground] of Object.entries(headings)) {
        holds('--dotab-danger', name, ground, 3);
        if (!fronts.includes(name)) holds('--dotab-accent', name, ground, 3);
      }
    });

    test("the lines of what is in front stand at 3:1: the focused window's across its heading, the front tab's on the tab", () => {
      holds('--dotab-accent', "the focused window's heading", headings["the focused window's heading"]!, 3);
      for (const name of fronts) holds('--dotab-accent-strong', name, headings[name]!, 3);
    });
  });
}
