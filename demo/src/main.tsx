import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { applyTheme, pageTopics, readStoredTheme } from 'dotab';
import 'dotab/styles.css';
import 'dotab/styles/base.css';

import App from './App.tsx';
import './demo.css';

// Before the first render, so a person who chose the light theme sees no dark flash on load.
applyTheme(readStoredTheme({ storageKey: 'dotab.demo.theme' }));

// What is no component announces on the page's bus, as the handler of a server's events would;
// here it is put within reach of the console, and of the demo's checks.
Object.assign(window, { demoTopics: pageTopics() });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
