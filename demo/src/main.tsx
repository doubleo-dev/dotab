import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { applyTheme, readStoredTheme } from 'dotab';
import 'dotab/styles.css';
import 'dotab/styles/base.css';

import App from './App.tsx';
import './demo.css';

// Before the first render, so a person who chose the light theme sees no dark flash on load.
applyTheme(readStoredTheme({ storageKey: 'dotab.demo.theme' }));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
