/**
 * The sizes, faces and print rules of the look, read from the stylesheets: nothing is drawn under
 * 12 pixels, a table's cells are 13, a tab's page title is the strongest text of its page, Korean
 * faces are named, words are not set in the monospaced face, every small target offers 24 by 24
 * pixels, and paper takes the light theme.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name: string): string => readFileSync(join(root, 'src', 'styles', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

interface Rule {
  /** The `@media` the rule stands in, or `null` at the top level. */
  /** The at-rules the rule stands in, outermost first (`@media print @supports selector(:has(*))`), or `null` at the top level. */
  readonly media: string | null;
  readonly selector: string;
  readonly declarations: ReadonlyMap<string, string>;
}

/** Every rule of a sheet, one per selector of its list, with the at-rules (`@media`, `@supports`) it stands in. */
function rulesOf(name: string): Rule[] {
  const sheet = read(name);
  const rules: Rule[] = [];
  const within: string[] = [];
  let head = '';
  let at = 0;
  while (at < sheet.length) {
    const character = sheet[at]!;
    const media = within.length === 0 ? null : within.join(' ');
    if (character === '{') {
      const trimmed = head.trim().replace(/\s+/g, ' ');
      if (trimmed.startsWith('@')) {
        within.push(trimmed);
        head = '';
        at += 1;
        continue;
      }
      const close = sheet.indexOf('}', at);
      const declarations = new Map<string, string>();
      for (const line of sheet.slice(at + 1, close).split(';')) {
        const colon = line.indexOf(':');
        if (colon > 0) declarations.set(line.slice(0, colon).trim(), line.slice(colon + 1).trim().replace(/\s+/g, ' '));
      }
      for (const selector of selectorsOf(trimmed)) rules.push({ media, selector, declarations });
      head = '';
      at = close + 1;
      continue;
    }
    if (character === '}') {
      within.pop();
      head = '';
    } else {
      head += character;
    }
    at += 1;
  }
  return rules;
}

/** A selector list's members, split at the commas outside every bracket. */
function selectorsOf(list: string): string[] {
  const selectors: string[] = [];
  let depth = 0;
  let from = 0;
  for (let at = 0; at <= list.length; at += 1) {
    const character = list[at];
    if (character === '(') depth += 1;
    else if (character === ')') depth -= 1;
    else if (character === undefined || (character === ',' && depth === 0)) {
      selectors.push(list.slice(from, at).trim().replace(/\s+/g, ' '));
      from = at + 1;
    }
  }
  return selectors;
}

const shell = rulesOf('shell.css');
const controls = rulesOf('controls.css');
const every = [...shell, ...controls, ...rulesOf('select.css')];

/** The declaration a selector's own top-level rules give a property, the last one winning. */
function declared(rules: readonly Rule[], selector: string, property: string): string | undefined {
  let value: string | undefined;
  for (const rule of rules) if (rule.media === null && rule.selector === selector && rule.declarations.has(property)) value = rule.declarations.get(property);
  return value;
}

/** A font size in pixels: `px` as it is, `rem` at the browser's 16 pixels, the base size token as the sheet gives it. */
function pixels(size: string): number | null {
  const token = /^var\((--dotab-(?:font-size|tab-name-size|list-type))\)$/.exec(size)?.[1];
  if (token !== undefined) return pixels(new RegExp(`${token}:\\s*([^;]+);`).exec(read('tokens.css'))?.[1] ?? '');
  const match = /^([\d.]+)(px|rem)$/.exec(size);
  if (!match) return null;
  return Number(match[1]) * (match[2] === 'rem' ? 16 : 1);
}

describe('type', () => {
  test('nothing is drawn under 12 pixels', () => {
    let seen = 0;
    for (const rule of every) {
      const size = rule.declarations.get('font-size');
      if (size === undefined || size === 'inherit') continue;
      const value = pixels(size);
      assert.ok(value !== null, `${rule.selector}: a size this test reads (${size})`);
      assert.ok(value >= 12, `${rule.selector} is ${size}`);
      seen += 1;
    }
    assert.ok(seen > 20, `${seen} sizes read`);
  });

  test("a table's cells are 13 pixels, its headings and a compact table's cells 12", () => {
    assert.equal(declared(controls, '.dotab-table', 'font-size'), '13px');
    assert.equal(declared(controls, '.dotab-table th', 'font-size'), '12px');
    assert.equal(declared(controls, '.dotab-table--compact td', 'font-size'), '12px');
  });

  test("a tab's page title is 16 pixels, at the house weight, in the main ink", () => {
    const title = '.dotab-page-header--tab .dotab-page-header__title';
    assert.equal(declared(controls, title, 'font-size'), '16px');
    assert.equal(declared(controls, title, 'font-weight'), '600');
    assert.equal(declared(controls, title, 'color'), 'var(--dotab-text)');
  });

  test('a field label is 12 pixels in the faint ink, its capitals and spacing kept for Latin letters', () => {
    assert.equal(declared(controls, '.dotab-field__label', 'font-size'), '12px');
    assert.equal(declared(controls, '.dotab-field__label', 'color'), 'var(--dotab-text-faint)');
    assert.equal(declared(controls, '.dotab-field__label', 'text-transform'), 'uppercase');
    assert.equal(declared(controls, '.dotab-field__label', 'letter-spacing'), '0.05em');
    const korean = controls.find((rule) => rule.selector.startsWith('.dotab-field__label:is(:lang(ko)'));
    assert.equal(korean?.declarations.get('letter-spacing'), 'normal', 'Hangul keeps its own spacing');
  });
});

describe('faces', () => {
  const tokens = read('tokens.css');

  test('the interface face names the systems\' own faces first, then a Korean face of each system', () => {
    const stack = /--dotab-font-sans:\s*([^;]+);/.exec(tokens)?.[1]?.split(',').map((face) => face.trim()) ?? [];
    assert.deepEqual(stack, [
      '-apple-system', 'BlinkMacSystemFont', "'Segoe UI'", 'Roboto', 'Helvetica', 'Arial',
      "'Apple SD Gothic Neo'", "'Malgun Gothic'", "'Noto Sans KR'", "'Noto Sans CJK KR'", 'sans-serif',
    ]);
  });

  test('a badge carries words in the interface face', () => {
    assert.equal(declared(controls, '.dotab-badge', 'font-family'), 'var(--dotab-font-sans)');
  });

  test('the monospaced face is kept for codes and glyphs alone', () => {
    const codes = new Set([
      '.dotab-brand__mark', '.dotab-tab-unknown', '.dotab-tab-failed__detail', '.dotab-tab-strip__glyph',
      '.dotab-launcher__glyph', '.dotab-menu__glyph', '.dotab-table__mono',
    ]);
    const mono = every.filter((rule) => rule.declarations.get('font-family') === 'var(--dotab-font-mono)').map((rule) => rule.selector);
    assert.ok(mono.length > 0);
    assert.deepEqual(mono.filter((selector) => !codes.has(selector)), []);
  });
});

describe('room', () => {
  test('every height of the viewport is given twice, the dynamic one after the plain: what the browser\'s bar leaves in view', () => {
    let found = 0;
    for (const name of ['base.css', 'shell.css', 'controls.css', 'select.css', 'tokens.css']) {
      for (const [, body = ''] of read(name).matchAll(/\{([^{}]*)\}/g)) {
        const lines = body.split(';').map((line) => line.trim().replace(/\s+/g, ' '));
        lines.forEach((line, at) => {
          if (/\d(vh|vb|vmin|vmax)\b/.test(line)) {
            found += 1;
            assert.equal(lines[at + 1], line.replace(/(\d)(vh|vb|vmin|vmax)\b/g, '$1d$2'), `${name}: ${line}`);
          }
        });
      }
    }
    assert.ok(found > 0, 'the frame has such a height');
    assert.equal(declared(shell, '.dotab-frame', 'height'), '100dvh', 'the last word on the frame');
  });

  test('a tab has no width of its own but its content, whose name keeps the floor a host can set', () => {
    assert.equal(declared(shell, '.dotab-tab-strip__tab', 'min-width'), undefined);
    assert.equal(declared(shell, '.dotab-tab-strip__room::before', 'max-width'), 'var(--dotab-tab-name-floor)');
    assert.match(read('tokens.css'), /--dotab-tab-name-floor: 8em;/);
  });
});

describe('targets', () => {
  test('a close mark, a window control and the "+" offer the pointer at least 24 by 24 pixels', () => {
    for (const selector of ['.dotab-tab-strip__close', '.dotab-window__control', '.dotab-launcher__toggle']) {
      // The close mark's width is given, for it is less on a tab that can be copied (the next test).
      assert.equal(declared(shell, selector, selector.endsWith('__close') ? 'width' : 'min-width'), '24px', `${selector} width`);
      assert.equal(declared(shell, selector, 'min-height'), '24px', `${selector} min-height`);
    }
  });

  // The one exception to 24 pixels, for these two marks alone, and the user's decision of 2026-12-28, told
  // that each is then about 15 pixels wide, under a finger too: "터치도 마우스와 똑같이" (the finger's as
  // the mouse's). They asked for the marks close to the name and to each other, measured in ink; there
  // are some 30 pixels for the two. A tab's menu, the Delete key and the middle button do what they do.
  test('the copy button and the close mark beside it are as wide as decided, and no less', () => {
    const beside = '.dotab-tab-strip:not(.dotab-tab-strip--no-copy) .dotab-tab-strip__copy + .dotab-tab-strip__close';
    assert.equal(declared(shell, '.dotab-tab-strip__copy', 'width'), '15.25px');
    assert.equal(declared(shell, beside, 'width'), '15px');
    const finger = /@media \(pointer: coarse\) \{\s*[^{]*\.dotab-tab-strip__copy \{\s*width: ([\d.]+)px;\s*\}[^{]*\{\s*width: ([\d.]+)px;/.exec(read('shell.css'));
    assert.deepEqual(finger?.slice(1).map(Number), [16.25, 14], 'under a finger the same room, the border nearer the close mark');
  });

  /** What a sheet lets hang on the pointer outside the switch that makes touch as a mouse: the prelude of each such block. */
  function unswitched(text: string): { readonly outside: string[]; readonly under: number } {
    const outside: string[] = [];
    let under = 0;
    const switched = (selector: string) => /^(?::where\(:root:not\(\[data-dotab-touch='same'\]\)\) |:root:not\(:where\(\[data-dotab-touch='same'\]\)\)$)/.test(selector);
    const asks = (prelude: string) => /^@(?:media|import|container|custom-media)\b/i.test(prelude) && /\b(?:any-)?(?:pointer|hover)\b/i.test(prelude);
    const walk = (body: string, prelude: string, pointer: boolean, held: boolean): void => {
      let own = '';
      for (let at = 0; at < body.length;) {
        const open = body.indexOf('{', at);
        if (open < 0) {
          own += body.slice(at);
          break;
        }
        // What stands before the block, past the last declaration or statement, is its prelude.
        const ahead = body.slice(at, open);
        const cut = ahead.lastIndexOf(';') + 1;
        own += ahead.slice(0, cut);
        const name = ahead.slice(cut).trim();
        let depth = 1;
        let end = open + 1;
        while (depth > 0) depth += { '{': 1, '}': -1 }[body[end++]!] ?? 0;
        walk(body.slice(open + 1, end - 1), name, pointer || asks(name), held || (!name.startsWith('@') && selectorsOf(name).every(switched)));
        at = end;
      }
      for (const statement of own.split(';')) if (asks(statement.trim())) outside.push(statement.trim());
      if (!pointer || !/[\w-]+\s*:/.test(own)) return;
      if (held) under += 1;
      else outside.push(prelude);
    };
    walk(text.replace(/\/\*[\s\S]*?\*\//g, ''), '', false, false);
    return { outside, under };
  }

  test('no rule that hangs on the pointer stands outside the switch that makes touch as a mouse', () => {
    let under = 0;
    for (const name of readdirSync(new URL('../src/styles/', import.meta.url))) {
      const found = unswitched(read(name));
      assert.deepEqual(found.outside, [], name);
      under += found.under;
    }
    assert.ok(under >= 20, `${under} rules under the switch`);
    // It sees every spelling.
    for (const bad of ['@media (pointer) { .a { top: 0 } }', '@media not (hover) { .a { top: 0 } }', '.a { @media (pointer: coarse) { top: 0 } }', '@MEDIA (ANY-POINTER: COARSE) { .a { top: 0 } }', '@media (width > 1px) { @media screen and (any-hover: none) { .a { top: 0 } } }', "@import './a.css' (pointer: coarse);", "@media (pointer: coarse) { :where(:root:not([data-dotab-touch='same'])) .a, .b { top: 0 } }"]) {
      assert.equal(unswitched(bad).outside.length, 1, bad);
    }
    assert.deepEqual(unswitched("@media (pointer: coarse) { :where(:root:not([data-dotab-touch='same'])) .a { top: 0 } } .pointer:hover { top: 0 }"), { outside: [], under: 1 });
  });

  test("the bar's selects and the link control's field are at least 24 pixels high", () => {
    for (const selector of ['.dotab-topbar__item select', '.dotab-locale-switch select', '.dotab-link-control__rename']) {
      assert.equal(declared(shell, selector, 'min-height'), '24px', selector);
    }
  });
});

describe('the bottom bar', () => {
  test('is as high as its token: a rule and the 24 pixels of a target, about half the top bar', () => {
    const height = (token: string) => Number(new RegExp(`${token}: (\\d+)px;`).exec(read('tokens.css'))?.[1]);
    assert.equal(height('--dotab-bottombar-height'), 25);
    assert.ok(height('--dotab-bottombar-height') <= height('--dotab-topbar-height') * 0.6);
    assert.equal(declared(shell, '.dotab-bottombar', 'height'), 'var(--dotab-bottombar-height)');
    assert.equal(declared(shell, '.dotab-bottombar', 'border-top'), '1px solid var(--dotab-border)');
    assert.equal(declared(shell, '.dotab-bottombar', 'flex'), '0 0 auto', 'the frame squeezes it no more than the top bar');
  });

  test('writes its figures in the smallest type, each of one width', () => {
    assert.equal(declared(shell, '.dotab-bottombar', 'font-size'), '12px');
    assert.equal(declared(shell, '.dotab-bottombar', 'font-variant-numeric'), 'tabular-nums');
  });
});

describe('a menu that holds the keyboard itself', () => {
  test('shows, taken by the keyboard, the ring a focused entry shows', () => {
    assert.equal(declared(shell, '.dotab-menu:focus-visible', 'outline'), declared(shell, '.dotab-menu__item:focus-visible', 'outline'));
    assert.equal(declared(shell, '.dotab-menu:focus-visible', 'outline'), '2px solid var(--dotab-accent-strong)');
  });
});

describe('a destructive button', () => {
  test('the danger button is the outline it always was: a program that uses it sees no change', () => {
    assert.equal(declared(controls, '.dotab-button--danger', 'background'), 'transparent');
    assert.equal(declared(controls, '.dotab-button--danger', 'border-color'), 'var(--dotab-danger)');
    assert.equal(declared(controls, '.dotab-button--danger', 'color'), 'var(--dotab-danger)');
    assert.equal(declared(controls, '.dotab-button--danger', 'font-weight'), undefined);
  });

  test('the confirmation of what destroys is filled in the danger colour and labelled in the ink set on it', () => {
    assert.equal(declared(controls, '.dotab-button--destructive', 'background'), 'var(--dotab-danger)');
    assert.equal(declared(controls, '.dotab-button--destructive', 'color'), 'var(--dotab-on-danger)');
  });
});

describe('print', () => {
  const tokens = read('tokens.css');
  const declarationsOf = (body: string) => new Map(body.split(';').map((line) => line.trim()).filter((line) => line.includes(':'))
    .map((line) => [line.slice(0, line.indexOf(':')).trim(), line.slice(line.indexOf(':') + 1).trim()] as const));
  const lightAt = tokens.indexOf(':root[data-theme="light"] {');
  const light = declarationsOf(tokens.slice(tokens.indexOf('{', lightAt) + 1, tokens.indexOf('}', lightAt)));
  const printAt = tokens.indexOf('@media print');
  const paperAt = tokens.indexOf('{', tokens.indexOf('{', printAt) + 1);
  const paper = declarationsOf(tokens.slice(paperAt + 1, tokens.indexOf('}', paperAt)));

  test('paper takes the light theme, on white, whatever the theme on screen', () => {
    assert.ok(printAt > lightAt, 'after the light theme');
    assert.match(tokens.slice(printAt, paperAt), /:root,\s*:root\[data-theme\]\s*$/);
    assert.deepEqual([...paper.keys()].sort(), [...light.keys()].sort(), 'the same tokens as the light theme');
    for (const [name, value] of light) {
      if (name === '--dotab-bg') assert.equal(paper.get(name), '#ffffff', 'the page is white');
      else assert.equal(paper.get(name), value, name);
    }
  });

  const PAPER = '@media print @supports selector(:has(*))';
  const always = shell.filter((rule) => rule.media === '@media print');
  const printed = shell.filter((rule) => rule.media === PAPER);
  const display = (selector: string) => always.find((rule) => rule.selector === selector)?.declarations.get('display');

  test('the layout for paper stands wholly under the condition that the browser can ask for the mark (:has): one that cannot prints the desk as drawn', () => {
    assert.ok(printed.length >= 5, `${printed.length} rules for paper under the condition`);
    for (const rule of always) {
      assert.doesNotMatch(rule.selector, /:has\(|tab-body--focused/, `${rule.selector} stands outside the condition`);
      assert.equal(rule.declarations.get('position'), undefined, `${rule.selector} places nothing outside the condition`);
    }
    assert.ok(printed.some((rule) => rule.selector === '.dotab-tab-body.dotab-tab-body--focused' && rule.declarations.get('position') === 'static'));
  });

  test('the bars, the menus and the skip link are never printed', () => {
    for (const selector of ['.dotab-topbar', '.dotab-bottombar', '.dotab-launcher__menu', '.dotab-menu', '.dotab-frame__skip-link']) {
      assert.equal(display(selector), 'none', selector);
    }
  });

  test('where a body is marked for paper, the strips, the dividers and every other body are not printed; where none is, the desk is left as drawn', () => {
    const hidden = printed.find((rule) => rule.selector.startsWith('.dotab-plane:has(.dotab-tab-body--focused) >'));
    assert.ok(hidden, 'the rule is scoped to a plane that holds a marked body');
    assert.equal(hidden.declarations.get('display'), 'none');
    for (const part of ['.dotab-plane__window', '.dotab-divider', '.dotab-tab-body:not(.dotab-tab-body--focused)']) assert.ok(hidden.selector.includes(part), part);
    for (const selector of ['.dotab-plane__window', '.dotab-divider', '.dotab-tab-body']) assert.equal(display(selector), undefined, `${selector} is not hidden unscoped`);
  });

  test('but the body in front of the focused window, whole: at its own height, with nothing to scroll', () => {
    const body = printed.find((rule) => rule.selector === '.dotab-tab-body.dotab-tab-body--focused');
    assert.ok(body);
    assert.equal(body.declarations.get('display'), 'block');
    assert.equal(body.declarations.get('position'), 'static');
    assert.equal(body.declarations.get('height'), 'auto !important');
    assert.equal(body.declarations.get('overflow'), 'visible');
    for (const selector of ['.dotab-desk', '.dotab-plane', '.dotab-frame__content']) {
      const rule = printed.find((candidate) => candidate.selector === `${selector}:has(.dotab-tab-body--focused)`);
      assert.equal(rule?.declarations.get('overflow'), 'visible', selector);
      assert.equal(rule?.declarations.get('height'), 'auto', selector);
    }
  });
});
