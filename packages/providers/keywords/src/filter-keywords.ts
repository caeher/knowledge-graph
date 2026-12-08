import {
  compareIds,
  KnowledgeGraphValidationError,
} from '@caeher/knowledge-graph-contracts';

import type { DocumentKeyword, KeywordFilterOptions } from './keyword-types.js';
import {
  DEFAULT_MAX_CORPUS_DOCUMENT_FREQUENCY_RATIO,
  DEFAULT_MAX_KEYWORDS,
  DEFAULT_MAX_NGRAM,
  DEFAULT_MAX_TERM_LENGTH,
  DEFAULT_MIN_FREQUENCY,
  DEFAULT_MIN_SCORE,
  DEFAULT_MIN_TERM_LENGTH,
} from './keyword-types.js';
import type { TfidfCorpus } from './tfidf-corpus.js';

export interface ResolvedKeywordFilters {
  readonly maxKeywords: number;
  readonly minScore: number;
  readonly minTermLength: number;
  readonly maxTermLength: number;
  readonly maxNgram: number;
  readonly minFrequency: number;
  readonly maxCorpusDocumentFrequencyRatio: number;
}

export function resolveKeywordFilters(
  options: KeywordFilterOptions = {},
): ResolvedKeywordFilters {
  const maxKeywords = options.maxKeywords ?? DEFAULT_MAX_KEYWORDS;
  if (!Number.isSafeInteger(maxKeywords) || maxKeywords < 0) {
    // El número de keywords debe estar siempre acotado.
    throw new KnowledgeGraphValidationError([
      { path: 'maxKeywords', reason: 'Expected a non-negative integer.' },
    ]);
  }
  return {
    maxKeywords,
    minScore: options.minScore ?? DEFAULT_MIN_SCORE,
    minTermLength: options.minTermLength ?? DEFAULT_MIN_TERM_LENGTH,
    maxTermLength: options.maxTermLength ?? DEFAULT_MAX_TERM_LENGTH,
    maxNgram: options.maxNgram ?? DEFAULT_MAX_NGRAM,
    minFrequency: options.minFrequency ?? DEFAULT_MIN_FREQUENCY,
    maxCorpusDocumentFrequencyRatio:
      options.maxCorpusDocumentFrequencyRatio ??
      DEFAULT_MAX_CORPUS_DOCUMENT_FREQUENCY_RATIO,
  };
}

interface RankedCandidate {
  readonly keyword: DocumentKeyword;
  readonly frequency: number;
}

export function applyKeywordFilters(
  candidates: readonly RankedCandidate[],
  filters: ResolvedKeywordFilters,
  corpus: TfidfCorpus | undefined,
  useCorpusFilter: boolean,
): readonly DocumentKeyword[] {
  const filtered = candidates.filter((candidate) => {
    const { keyword, frequency } = candidate;
    const ngramSize = keyword.canonical.split(' ').length;
    if (ngramSize > filters.maxNgram) {
      return false;
    }
    if (keyword.canonical.length < filters.minTermLength) {
      return false;
    }
    if (keyword.canonical.length > filters.maxTermLength) {
      return false;
    }
    if (frequency < filters.minFrequency) {
      return false;
    }
    if (keyword.score < filters.minScore) {
      return false;
    }
    // Con un solo documento todos sus términos estarían en el 100 % del corpus.
    if (useCorpusFilter && corpus !== undefined && corpus.size > 1) {
      const ratio = corpus.getDocumentFrequencyRatio(keyword.canonical);
      if (ratio > filters.maxCorpusDocumentFrequencyRatio) {
        return false;
      }
    }
    return true;
  });

  const sorted = [...filtered].sort((left, right) => {
    if (right.keyword.score !== left.keyword.score) {
      return right.keyword.score - left.keyword.score;
    }
    if (right.frequency !== left.frequency) {
      return right.frequency - left.frequency;
    }
    return compareIds(left.keyword.canonical, right.keyword.canonical);
  });

  return sorted.slice(0, filters.maxKeywords).map((entry) => entry.keyword);
}

export function normalizeScores(
  scores: ReadonlyMap<string, number>,
): Map<string, number> {
  let max = 0;
  for (const value of scores.values()) {
    if (value > max) {
      max = value;
    }
  }
  const normalized = new Map<string, number>();
  if (max <= 0) {
    return normalized;
  }
  for (const [term, value] of scores) {
    normalized.set(term, value / max);
  }
  return normalized;
}
