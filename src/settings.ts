/**
 * The settings on the page: the custom properties the tokens read, set on the document element from
 * script. No style attribute is written in markup and no style element is made, so a page whose
 * content policy allows its own stylesheets alone (`style-src 'self'`) takes them.
 */
import { settingsProperties, type DotabSettings } from './core/settings.ts';

type Layer = Readonly<Record<string, string>>;

/** What is applied to each document element, the latest last: the one drawn. */
const LAYERS = new WeakMap<HTMLElement, Layer[]>();

function show(root: HTMLElement, from: Layer = {}, to: Layer = {}): void {
  for (const name of Object.keys(from)) if (!Object.hasOwn(to, name)) root.style.removeProperty(name);
  for (const [name, value] of Object.entries(to)) root.style.setProperty(name, value);
  if (root.getAttribute('style') === '') root.removeAttribute('style');
}

/**
 * Draws the page with `settings` (of `readSettings`) and returns the way to take them away again.
 * The desk does this itself with the settings it is handed; call it for a page that has no desk, or
 * before the first paint, as with `applyTheme`. Applied more than once, the latest is drawn, and
 * the one before it again when that is taken away.
 *
 * The properties stand on the document element, where the tokens are computed: on an element inside
 * the page they would change nothing. `root` names that of another document (a frame's). Both
 * themes are set at once, so a change of theme, and paper, need nothing more. A token a program's
 * own sheet sets (`--dotab-accent`) wins over the settings, as it does over the sheet's default.
 */
export function applySettings(settings: DotabSettings, root: HTMLElement = document.documentElement): () => void {
  const layers = LAYERS.get(root) ?? [];
  LAYERS.set(root, layers);
  const layer = settingsProperties(settings);
  show(root, layers.at(-1), layer);
  layers.push(layer);
  return () => {
    const at = layers.indexOf(layer);
    if (at === -1) return;
    layers.splice(at, 1);
    if (at === layers.length) show(root, layer, layers.at(-1));
  };
}
