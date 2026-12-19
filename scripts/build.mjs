// Builds `dist/`: the compiled modules with their declarations and source maps, and the
// stylesheets as they are written. Run by `npm run build`, and by `prepare` when the package is
// installed from its repository.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const compiler = join(root, 'node_modules', 'typescript', 'bin', 'tsc');

if (!existsSync(compiler)) {
  console.error('dotab: the TypeScript compiler is not installed (run `npm install` with development dependencies).');
  process.exit(1);
}

rmSync(dist, { recursive: true, force: true });

const compiled = spawnSync(process.execPath, [compiler, '--project', join(root, 'tsconfig.build.json')], {
  cwd: root,
  stdio: 'inherit',
});
if (compiled.status !== 0) process.exit(compiled.status ?? 1);

// The stylesheets are copied as written, except the index: its imports are set in place, so
// `dotab/styles.css` is one file that any toolchain, or a plain <link>, takes whole.
const styles = join(root, 'src', 'styles');
mkdirSync(join(dist, 'styles'), { recursive: true });
for (const name of readdirSync(styles)) {
  if (!name.endsWith('.css')) continue;
  if (name !== 'index.css') {
    cpSync(join(styles, name), join(dist, 'styles', name));
    continue;
  }
  const inlined = readFileSync(join(styles, name), 'utf8').replace(
    /^@import '\.\/([a-z-]+\.css)';$/gm,
    (_line, part) => readFileSync(join(styles, part), 'utf8').trimEnd(),
  );
  if (inlined.includes('@import')) {
    console.error('dotab: src/styles/index.css holds an import the build does not know how to set in place.');
    process.exit(1);
  }
  writeFileSync(join(dist, 'styles', name), `${inlined}\n`);
}

console.log('dotab: built dist/');
