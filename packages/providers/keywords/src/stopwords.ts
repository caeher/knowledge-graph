import { canonicalizeTerm } from './canonicalize-term.js';
import { ENGLISH_STOPWORDS } from './stopwords-en.js';
import { SPANISH_STOPWORDS } from './stopwords-es.js';

const LANGUAGE_STOPWORDS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ['en', canonicalSet(ENGLISH_STOPWORDS, 'en')],
  ['es', canonicalSet(SPANISH_STOPWORDS, 'es')],
]);

/** Los términos se comparan en forma canónica: `this` se busca como `thi`. */
function canonicalSet(
  words: Iterable<string>,
  language: string,
): ReadonlySet<string> {
  return new Set(Array.from(words, (word) => canonicalizeTerm(word, language)));
}

export function resolveStopwords(
  language: string,
  additional: readonly string[] = [],
): ReadonlySet<string> {
  const base =
    LANGUAGE_STOPWORDS.get(language.slice(0, 2).toLowerCase()) ?? new Set();
  return additional.length === 0
    ? base
    : new Set([...base, ...canonicalSet(additional, language)]);
}
