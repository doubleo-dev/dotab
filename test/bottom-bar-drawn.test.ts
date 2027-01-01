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
