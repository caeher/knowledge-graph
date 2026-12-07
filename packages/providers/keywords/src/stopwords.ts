import { ENGLISH_STOPWORDS } from './stopwords-en.js';
import { SPANISH_STOPWORDS } from './stopwords-es.js';
import { canonicalizeTerm } from './canonicalize-term.js';

const LANGUAGE_STOPWORDS: Readonly<Record<string, ReadonlySet<string>>> = {
  en: ENGLISH_STOPWORDS,
  es: SPANISH_STOPWORDS,
};

export function resolveStopwords(
  language: string,
  additional: readonly string[] = [],
): ReadonlySet<string> {
  const base =
    LANGUAGE_STOPWORDS[language] ??
    LANGUAGE_STOPWORDS[language.slice(0, 2)] ??
    new Set<string>();
  if (additional.length === 0) {
    return base;
  }
  const merged = new Set(base);
  for (const word of additional) {
    merged.add(canonicalizeTerm(word, language));
  }
  return merged;
}
