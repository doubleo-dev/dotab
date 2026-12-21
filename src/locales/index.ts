/**
 * The desk's words in five languages, and each language's name in itself for a language switch.
 * `labelsFor` takes a locale tag as a browser gives it (`ko`, `ko-KR`, `uz-Latn-UZ`) and answers
 * English for a language it does not hold.
 */
import { DEFAULT_EXTRA_LABELS, DEFAULT_LABELS, type DotabAllLabels } from './labels.ts';
import { kk } from './kk.ts';
import { ko } from './ko.ts';
import { uz } from './uz.ts';
import { vi } from './vi.ts';

/** English: the default words, the first set and those added since, under its language tag. */
export const en: DotabAllLabels = { ...DEFAULT_LABELS, ...DEFAULT_EXTRA_LABELS };
export { kk, ko, uz, vi };
export { DEFAULT_EXTRA_LABELS, DEFAULT_LABELS, formatLabel } from './labels.ts';
export type { DotabAllLabels, DotabExtraLabels, DotabLabels } from './labels.ts';

/** The languages this package holds label sets for. */
export type DotabLocale = 'en' | 'ko' | 'vi' | 'uz' | 'kk';

/** The five languages, in the order a language switch lists them. */
export const DOTAB_LOCALES: readonly DotabLocale[] = ['en', 'ko', 'vi', 'uz', 'kk'];

/** Each language's name, written in that language. */
export const LOCALE_NAMES: Readonly<Record<DotabLocale, string>> = {
  en: 'English',
  ko: '한국어',
  vi: 'Tiếng Việt',
  uz: 'Oʻzbekcha',
  kk: 'Қазақша',
};

const LABELS: Readonly<Record<DotabLocale, DotabAllLabels>> = { en, ko, vi, uz, kk };

/** The label set of a locale tag, by its language; English for one this package does not hold. */
export function labelsFor(locale: string): DotabAllLabels {
  const language = locale.toLowerCase().split(/[-_]/)[0] ?? '';
  return Object.hasOwn(LABELS, language) ? LABELS[language as DotabLocale] : en;
}
