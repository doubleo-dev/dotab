/**
 * dotab: a desk of tiled windows and tabs. This entry is everything a React program needs: the
 * model (`dotab/core`), the components and hooks (`dotab/react`) and the English words. The
 * stylesheet is imported on its own: `import 'dotab/styles.css'`.
 */
export * from './core/index.ts';
export * from './react/index.ts';
export { DEFAULT_EXTRA_LABELS, DEFAULT_LABELS, formatLabel } from './locales/labels.ts';
export type { DotabAllLabels, DotabExtraLabels, DotabLabels } from './locales/labels.ts';
