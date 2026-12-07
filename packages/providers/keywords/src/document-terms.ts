import type { SourceTextRange } from '@knowledge-graph/contracts';

import type { KeywordAppearance } from './keyword-types.js';
import { type SourceToken, tokenizeSource } from './tokenize-source.js';

export interface TermOccurrenceBucket {
  readonly appearances: readonly KeywordAppearance[];
}

export interface DocumentTermMap {
  readonly unigrams: ReadonlyMap<string, TermOccurrenceBucket>;
  readonly ngrams: ReadonlyMap<string, TermOccurrenceBucket>;
}

type MutableBucket = KeywordAppearance[];

function toRange(token: SourceToken): SourceTextRange {
  return { start: token.start, end: token.end };
}

function appendAppearance(
  map: Map<string, MutableBucket>,
  canonical: string,
  appearance: KeywordAppearance,
): void {
  const existing = map.get(canonical);
  if (existing === undefined) {
    map.set(canonical, [appearance]);
    return;
  }
  existing.push(appearance);
}

function freezeBuckets(
  map: ReadonlyMap<string, MutableBucket>,
): ReadonlyMap<string, TermOccurrenceBucket> {
  const frozen = new Map<string, TermOccurrenceBucket>();
  for (const [key, appearances] of map) {
    frozen.set(key, { appearances: [...appearances] });
  }
  return frozen;
}

/**
 * Indexa unigramas y n-gramas con sus rangos en el documento.
 */
export function buildDocumentTermMap(
  source: string,
  language: string,
  maxNgram: number,
): DocumentTermMap {
  const tokens = tokenizeSource(source, language);
  const unigrams = new Map<string, MutableBucket>();
  const ngrams = new Map<string, MutableBucket>();

  for (const token of tokens) {
    appendAppearance(unigrams, token.canonical, {
      surface: token.surface,
      range: toRange(token),
    });
  }

  const cappedNgram = Math.max(1, maxNgram);
  if (cappedNgram >= 2) {
    for (let index = 0; index < tokens.length; index += 1) {
      let phrase = tokens[index]?.canonical ?? '';
      let surface = tokens[index]?.surface ?? '';
      const start = tokens[index]?.start ?? 0;
      let end = tokens[index]?.end ?? 0;
      for (
        let size = 2;
        size <= cappedNgram && index + size - 1 < tokens.length;
        size += 1
      ) {
        const next = tokens[index + size - 1];
        if (next === undefined) {
          break;
        }
        phrase = `${phrase} ${next.canonical}`;
        surface = `${surface} ${next.surface}`;
        end = next.end;
        appendAppearance(ngrams, phrase, {
          surface,
          range: { start, end },
        });
      }
    }
  }

  return {
    unigrams: freezeBuckets(unigrams),
    ngrams: freezeBuckets(ngrams),
  };
}

export function countTerms(
  map: ReadonlyMap<string, TermOccurrenceBucket>,
): number {
  let total = 0;
  for (const bucket of map.values()) {
    total += bucket.appearances.length;
  }
  return total;
}
