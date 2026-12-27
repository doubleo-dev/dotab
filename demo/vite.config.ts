import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.resolve(here, '../src');

// The demo reads the library's own sources, not its build: an edit under `src/` shows at once.
// The aliases mirror the package's `exports`, so the demo imports exactly what a program would.
export default defineConfig({
  root: here,
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^dotab\/styles\.css$/, replacement: path.join(source, 'styles/index.css') },
      { find: /^dotab\/styles\/(.+\.css)$/, replacement: path.join(source, 'styles/$1') },
      { find: /^dotab\/locales$/, replacement: path.join(source, 'locales/index.ts') },
      { find: /^dotab\/core$/, replacement: path.join(source, 'core/index.ts') },
      { find: /^dotab\/react$/, replacement: path.join(source, 'react/index.ts') },
      { find: /^dotab\/vanilla$/, replacement: path.join(source, 'vanilla/index.ts') },
      { find: /^dotab\/viewer$/, replacement: path.join(source, 'viewer/index.ts') },
      { find: /^dotab$/, replacement: path.join(source, 'index.ts') },
    ],
  },
  server: { port: 5290, strictPort: true, host: '127.0.0.1' },
  preview: { port: 5290, strictPort: true, host: '127.0.0.1' },
  build: {
    outDir: path.join(here, 'dist'),
    emptyOutDir: true,
    sourcemap: true,
    // Three pages: the React program, the same desk in a page with no React of its own, and the
    // file viewer by itself.
    rollupOptions: { input: { index: path.join(here, 'index.html'), vanilla: path.join(here, 'vanilla.html'), viewer: path.join(here, 'viewer.html') } },
  },
});
