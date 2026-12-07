import { detectLanguage } from '@knowledge-graph/provider-chunking';

import { buildDocumentTermMap } from './document-terms.js';
import {
  applyKeywordFilters,
  normalizeScores,
  resolveKeywordFilters,
} from './filter-keywords.js';
import type {
  DocumentKeyword,
  ExtractKeywordsInput,
  ExtractKeywordsOptions,
  ExtractKeywordsResult,
  KeywordExtractionMethod,
} from './keyword-types.js';
import { resolveStopwords } from './stopwords.js';
import type { TfidfCorpus } from './tfidf-corpus.js';
import { scoreTermsWithYake } from './yake.js';

export interface ExtractKeywordsRuntime {
  readonly corpus: TfidfCorpus;
  readonly defaultMethod: KeywordExtractionMethod;
}

export function extractKeywords(
  input: ExtractKeywordsInput,
  runtime: ExtractKeywordsRuntime,
  options: ExtractKeywordsOptions = {},
): ExtractKeywordsResult {
  const method = options.method ?? runtime.defaultMethod;
  const language =
    options.language ?? input.language ?? detectLanguage(input.source);
  const filters = resolveKeywordFilters(options);
  const stopwords = resolveStopwords(
    language,
    options.additionalStopwords ?? [],
  );

  const termMap = buildDocumentTermMap(
    input.source,
    language,
    filters.maxNgram,
  );

  const combinedTerms = new Map<
    string,
    { appearances: DocumentKeyword['appearances'] }
  >();
  for (const [term, bucket] of termMap.unigrams) {
    combinedTerms.set(term, { appearances: [...bucket.appearances] });
  }
  for (const [term, bucket] of termMap.ngrams) {
    const existing = combinedTerms.get(term);
    if (existing === undefined) {
      combinedTerms.set(term, { appearances: [...bucket.appearances] });
    } else {
      combinedTerms.set(term, {
        appearances: [...existing.appearances, ...bucket.appearances],
      });
    }
  }

  const registerInCorpus = options.registerInCorpus ?? method === 'tf-idf';
  if (method === 'tf-idf' && registerInCorpus) {
    runtime.corpus.addDocument(
      input.documentId,
      input.source,
      language,
      filters.maxNgram,
    );
  }

  let rawScores: Map<string, number>;
  switch (method) {
    case 'tf-idf': {
      rawScores = new Map<string, number>();
      for (const term of combinedTerms.keys()) {
        if (stopwords.has(term)) {
          continue;
        }
        rawScores.set(term, runtime.corpus.scoreTerm(input.documentId, term));
      }
      break;
    }
    case 'yake': {
      rawScores = scoreTermsWithYake(
        input.source,
        language,
        filters.maxNgram,
        options.additionalStopwords ?? [],
      );
      break;
    }
    default: {
      const exhaustive: never = method;
      throw new Error(`Unsupported keyword method: ${String(exhaustive)}`);
    }
  }

  const normalized = normalizeScores(rawScores);

  const candidates: {
    keyword: DocumentKeyword;
    frequency: number;
  }[] = [];

  for (const [term, appearances] of combinedTerms) {
    if (stopwords.has(term)) {
      continue;
    }
    const score = normalized.get(term);
    if (score === undefined) {
      continue;
    }
    const keyword: DocumentKeyword = {
      canonical: term,
      score,
      method,
      appearances: appearances.appearances,
    };
    candidates.push({
      keyword,
      frequency: appearances.appearances.length,
    });
  }

  const keywords = applyKeywordFilters(
    candidates,
    filters,
    runtime.corpus,
    method === 'tf-idf',
  );

  return {
    documentId: input.documentId,
    language,
    method,
    keywords,
  };
}
