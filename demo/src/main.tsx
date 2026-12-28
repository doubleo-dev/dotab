import { touchFromAddress } from './touch.ts';
import { closeSelectList, ownSelect, ownSelects } from 'dotab/vanilla';
import { createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { applyTheme, DeskMenu, pageTopics, readStoredTheme, type DeskMenuItem } from 'dotab';
import 'dotab/styles.css';
import 'dotab/styles/base.css';

import App from './App.tsx';
import './demo.css';

touchFromAddress();

// Before the first render, so a person who chose the light theme sees no dark flash on load.
applyTheme(readStoredTheme({ storageKey: 'dotab.demo.theme' }));

// What is no component announces on the page's bus, as the handler of a server's events would;
// here it is put within reach of the console, and of the demo's checks.
Object.assign(window, { demoTopics: pageTopics() });

// For the demo's checks: one of the desk's menus opened with entries of the check's own, as a
// program that composes a desk of its own may open one (`data-menu="check"`).
function demoMenu(entries: readonly Omit<DeskMenuItem, 'onSelect'>[]): true {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const items = entries.map((entry) => ({ ...entry, onSelect: () => {} }));
  const close = () => {
    root.unmount();
    host.remove();
  };
  root.render(createElement(DeskMenu, { kind: 'check', label: 'Check', anchor: { left: 100, top: 100, right: 100, bottom: 100 }, items, onClose: close }));
  return true;
}
Object.assign(window, { demoMenu });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// For the checks of a page's own selects.
Object.assign(window, { dotabSelect: { closeSelectList, ownSelect, ownSelects } });
