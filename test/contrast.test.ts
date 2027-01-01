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

/** A token's value, or, for one the settings may give (`var(--dotab-dark-accent, #4fd1c5)`), the one it has without them. */
function parse(given: string): Colour {
  const value = /^var\(--dotab-[a-z0-9-]+, (.+)\)$/.exec(given)?.[1] ?? given;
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
/** The inks of a tab in a link group, as the sheet gives them; what a linked tab's rule leaves out is every tab's. */
const LINKED = {
  behind: { label: STRIP.behind.label, close: colourOf('.dotab-tab-strip__tab--linked .dotab-tab-strip__close') ?? STRIP.behind.close },
  front: STRIP.front,
};
/** The declarations of the top-level rule of exactly this selector. */
function ruleOf(selector: string): Map<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rule = new RegExp(`(?:^|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(shell);
  assert.ok(rule !== null, `${selector} has a rule`);
  return new Map(rule[1]!.split(';').filter((line) => line.includes(':')).map((line) => [line.slice(0, line.indexOf(':')).trim(), line.slice(line.indexOf(':') + 1).trim()]));
}

const TINT = 'var(--dotab-tab-link-soft)';
/**
 * How often the sheet lays a group's tint on a tab, behind and in front: once as the ground and
 * once for a shadow of it whose spread fills the tab (from each side, so past half its height).
 */
const LAID = (() => {
  const behind = ruleOf('.dotab-tab-strip__tab--linked');
  const front = ruleOf('.dotab-tab-strip__tab--linked.dotab-tab-strip__tab--active');
  const ground = (front.get('background') ?? behind.get('background')) === TINT ? 1 : 0;
  const fills = (rule: Map<string, string>) => [...(rule.get('box-shadow') ?? '').matchAll(/inset 0 0 0 (\d+)px var\(--dotab-tab-link-soft\)/g)].filter((match) => Number(match[1]) >= 50).length;
  return { behind: (behind.get('background') === TINT ? 1 : 0) + fills(behind), front: ground + fills(front) };
})();

const SLOTS = ['amber', 'cyan', 'violet', 'lime', 'rose', 'slate', 'teal', 'coral'];

/** How far apart two opaque colours look: a hundred times their distance in OKLab. */
function apart(a: Colour, b: Colour): number {
  const lab = ({ rgb }: Colour): [number, number, number] => {
    const [r, g, b] = rgb.map((channel) => {
      const c = channel / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const [one, other] = [lab(a), lab(b)];
  return 100 * Math.hypot(one[0] - other[0], one[1] - other[1], one[2] - other[2]);
}
const TEXT = ['--dotab-text', '--dotab-text-muted', '--dotab-text-faint', '--dotab-accent-strong'];
const STATES = ['ok', 'warn', 'danger', 'info'];

test('each of the eight slots of a linked tab takes the line and the ground of its own group', () => {
  for (const [index, slot] of SLOTS.entries()) {
    assert.deepEqual([...ruleOf(`.dotab-tab-strip__tab--linked[data-link-slot="${index}"]`)],
      [['--dotab-tab-link', `var(--dotab-link-${index})`], ['--dotab-tab-link-soft', `var(--dotab-link-${index}-soft)`]], slot);
  }
});

test("a mark of the link control takes its own group's colour", () => {
  for (const [index, slot] of SLOTS.entries()) assert.equal(ruleOf(`.dotab-link-badge--${index}`).get('background'), `var(--dotab-link-${index})`, slot);
});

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

  /** A linked tab's grounds: its group's tint over the heading, focused or not, as often as the sheet lays it. */
  const linked = SLOTS.flatMap((slot, index) => ['a heading', "the focused window's heading"].map((under) => {
    const tint = colour(`--dotab-link-${index}-soft`);
    const laid = (times: number) => Array.from({ length: times }).reduce<Colour>((ground) => over(tint, ground), headings[under]!);
    return { slot, under, behind: laid(LAID.behind), front: laid(LAID.front) };
  }));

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

    test("a linked tab's text reads at 4.5:1 in the inks the sheet draws it in, on each of the eight tints: behind and in front, its window focused or not", () => {
      assert.equal(linked.length, 16);
      for (const { slot, under, behind, front } of linked) {
        for (const [place, ground, inks] of [['behind', behind, LINKED.behind], ['in front', front, LINKED.front]] as const) {
          holds(inks.label, `a ${slot} tab ${place}, ${under} (the label)`, ground, 4.5);
          holds(inks.close, `a ${slot} tab ${place}, ${under} (the close mark)`, ground, 4.5);
        }
      }
    });

    test("the glyph's letters read at 4.5:1 on the box they stand in, which is opaque on any tab", () => {
      for (const ink of [STRIP.behind.label, STRIP.front.label]) holds(ink, "the glyph's box", colour('--dotab-bg-panel-muted'), 4.5);
    });

    test("the outline of a tab a drag would drop on stands at 3:1: on a tab behind, and on the tab in front", () => {
      const inkOf = (selector: string, property: string) => /var\((--dotab-[a-z-]+)\)/.exec(ruleOf(selector).get(property) ?? '')?.[1] ?? 'none';
      const target = '.dotab-tab-strip__tab--drop-target';
      const front = inkOf(`.dotab-tab-strip__tab--active${target}`, 'outline-color');
      for (const [name, ground] of Object.entries(headings)) holds(fronts.includes(name) ? front : inkOf(target, 'outline'), name, ground, 3);
    });

    test("a linked tab's line, in its group's strong tone, stands at 3:1 on its ground, behind and in front", () => {
      for (const { slot, under, behind, front } of linked) {
        const line = `--dotab-link-${SLOTS.indexOf(slot)}`;
        holds(line, `a ${slot} tab behind, ${under}`, behind, 3);
        holds(line, `a ${slot} tab in front, ${under}`, front, 3);
      }
    });

    test("on each of the eight tints a close mark under the pointer, the keyboard's ring and a drop target's outline stand at 3:1", () => {
      for (const { slot, under, behind, front } of linked) {
        for (const [place, ground] of [['behind', behind], ['in front', front]] as const) {
          holds('--dotab-danger', `a ${slot} tab ${place}, ${under}`, ground, 3);
          holds('--dotab-accent-strong', `a ${slot} tab ${place}, ${under}`, ground, 3);
        }
      }
    });

    test("the eight groups' strong tones, the line along a linked tab's top, are told apart at a glance", () => {
      const tones = SLOTS.map((slot, index) => ({ slot, tone: colour(`--dotab-link-${index}`) }));
      for (const [at, one] of tones.entries()) {
        for (const other of tones.slice(at + 1)) {
          const seen = apart(one.tone, other.tone);
          assert.ok(seen >= 6, `${one.slot} and ${other.slot}: ${seen.toFixed(1)} apart, under 6`);
        }
      }
    });

    test('the eight tints are pastels, and still told apart: from each other, from a tab in no group, and in front from behind', () => {
      const differ = (a: Colour, b: Colour, what: string) => assert.ok(apart(a, b) >= 1.8, `${what}: ${apart(a, b).toFixed(1)} apart, under 1.8`);
      const grey = (tint: Colour): Colour => { const channel = 255 * (luminance(tint) <= 0.0031308 ? luminance(tint) * 12.92 : 1.055 * luminance(tint) ** (1 / 2.4) - 0.055); return { rgb: [channel, channel, channel], alpha: 1 }; };
      for (const { slot, under, front } of linked) {
        const strength = apart(front, grey(front));
        assert.ok(strength <= 7, `${slot} in front, ${under}: ${strength.toFixed(1)} from a grey as light, over 7`);
      }
      for (const one of linked) {
        differ(one.behind, headings[one.under]!, `${one.slot} and no group, behind, ${one.under}`);
        const plainFront = one.under === 'a heading' ? 'the tab in front' : 'the tab in front of the focused window';
        differ(one.front, headings[plainFront]!, `${one.slot} and no group, in front, ${one.under}`);
        differ(one.front, one.behind, `${one.slot} in front and behind, ${one.under}`);
        for (const other of linked) {
          if (other.under !== one.under || other.slot <= one.slot) continue;
          differ(one.behind, other.behind, `${one.slot} and ${other.slot}, behind, ${one.under}`);
          differ(one.front, other.front, `${one.slot} and ${other.slot}, in front, ${one.under}`);
        }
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

    test('every ink of the bottom bar, its states among them, reads at 4.5:1 on the bar and on its list', () => {
      const inks = new Set<string>();
      for (const [, selector = '', body = ''] of shell.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (!selector.includes('.dotab-bottombar')) continue;
        const given = /(?:^|;)\s*color:\s*([^;]+)/.exec(body)?.[1]?.trim();
        // The one rule it shares with the rest of the chrome gives the main ink.
        if (given !== undefined) inks.add(/^var\((--dotab-[a-z-]+)\)$/.exec(given)?.[1] ?? given);
      }
      for (const ink of ['--dotab-text', '--dotab-text-faint', '--dotab-ok', '--dotab-warn', '--dotab-danger', '--dotab-accent-strong']) assert.ok(inks.has(ink), `${ink} is used`);
      for (const place of ['.dotab-bottombar', '.dotab-bottombar__list']) {
        const ground = /^var\((.+)\)$/.exec(ruleOf(place).get('background')!)![1]!;
        for (const ink of inks) holds(ink, `${place} (${ground})`, colour(ground), 4.5);
      }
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

describe('the page behind a modal floating window', () => {
  for (const [theme, tokens] of [['dark', dark], ['light', light]] as const) {
    test(`${theme}: text and muted text still read at 4.5:1 through its dimming`, () => {
      const veil = parse(tokens.get('--dotab-float-overlay')!);
      assert.ok(veil.alpha > 0, 'it dims');
      for (const ink of ['--dotab-text', '--dotab-text-muted']) {
        for (const ground of SURFACES) {
          const seen = ratio(over(veil, parse(tokens.get(ink)!)), over(veil, parse(tokens.get(ground)!)));
          assert.ok(seen >= 4.5, `${ink} on ${ground}: ${seen.toFixed(2)}`);
        }
      }
    });
  }
});
