/**
 * The frame and the bottom bar as React writes them, without a browser: the components are compiled
 * here as they are loaded, since Node reads no JSX.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

registerHooks({
  load(url, context, nextLoad) {
    if (!url.endsWith('.tsx')) return nextLoad(url, context);
    const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), 'utf8'), {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
    });
    return { format: 'module', source: outputText, shortCircuit: true };
  },
});
const { AppFrame } = await import('../src/react/TopBar.tsx');
const { BottomBar, BottomBarGroup, BottomBarItem } = await import('../src/react/BottomBar.tsx');

test('a program that gives no bottom bar has the frame of 5.0.1, element for element; one that gives one has it after the content', () => {
  const skip = '<a class="dotab-frame__skip-link" href="#dotab-content">Skip to content</a>';
  const content = '<main id="dotab-content" class="dotab-frame__content">desk</main>';
  assert.equal(renderToStaticMarkup(h(AppFrame, { children: 'desk' })), `<div class="dotab-frame">${skip}${content}</div>`);
  const drawn = renderToStaticMarkup(h(AppFrame, { bottomBar: h(BottomBar, { label: 'Figures' }, h(BottomBarGroup, null, h(BottomBarItem, { value: 1 }))), children: 'desk' }));
  assert.ok(drawn.includes(`${content}<footer class="dotab-bottombar" aria-label="Figures">`), drawn);
});

test('a figure that is not there is never good, whatever the program says of it, and keeps the room of its mark; any other state stands with it', () => {
  const draw = (value: string | number | null | undefined, state: 'ok' | 'warn' | 'danger' | 'muted') => renderToStaticMarkup(h(BottomBarItem, { label: 'Load', value, unit: '%', state }));
  for (const value of [null, undefined, '', NaN]) {
    const good = draw(value, 'ok');
    assert.ok(good.includes('<span class="dotab-bottombar__mark" aria-hidden="true"></span>') && !good.includes('data-state'), good);
    assert.ok(good.includes('<span class="dotab-bottombar__said">Load, No value</span>'), good);
    for (const [state, mark, word] of [['warn', '\u25B2', 'Warning'], ['danger', '\u25C6', 'Danger'], ['muted', '\u25CB', 'Not current']] as const) {
      const drawn = draw(value, state);
      assert.ok(drawn.includes(`data-state="${state}"`) && drawn.includes(`aria-hidden="true">${mark}</span>`), drawn);
      assert.ok(drawn.includes(`<span class="dotab-bottombar__said">Load, No value, ${word}</span>`), drawn);
    }
  }
  assert.ok(renderToStaticMarkup(h(BottomBarItem, { label: 'Load', value: 0, unit: '%', state: 'ok' })).includes('>Load, 0 %, Good<'), 'a nought is a figure');
});

test('what a tooltip says is read out too: after a plain figure, and as the description the browser makes of it on one to press', () => {
  const plain = renderToStaticMarkup(h(BottomBarItem, { label: 'Load', value: 5, title: 'Of all processors' }));
  assert.ok(plain.includes('>Load, 5, Of all processors<') && plain.includes('title="Of all processors"'), plain);
  const button = renderToStaticMarkup(h(BottomBarItem, { label: 'Load', value: 5, title: 'Of all processors', onClick: () => {} }));
  assert.ok(button.startsWith('<button') && button.includes('title="Of all processors"') && button.includes('>Load, 5<'), button);
});
