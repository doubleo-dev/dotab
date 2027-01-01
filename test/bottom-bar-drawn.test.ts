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

test('a figure that is not there has no state, whatever the program says of it, and keeps the room of its mark', () => {
  for (const value of [null, undefined, '', NaN]) {
    for (const state of ['ok', 'warn', 'danger'] as const) {
      const drawn = renderToStaticMarkup(h(BottomBarItem, { label: 'Load', value, unit: '%', state }));
      assert.ok(drawn.includes('<span class="dotab-bottombar__mark" aria-hidden="true"></span>') && !drawn.includes('data-state'), drawn);
      assert.ok(drawn.includes('<span class="dotab-bottombar__said">Load, No value</span>'), drawn);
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
