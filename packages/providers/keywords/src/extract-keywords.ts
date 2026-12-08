import { KnowledgeGraphConfigurationError } from '@caeher/knowledge-graph-contracts';
import { detectLanguage } from '@caeher/knowledge-graph-provider-chunking';

import { buildDocumentTermMap, countTerms } from './document-terms.js';
import {
  applyKeywordFilters,
  normalizeScores,
  resolveKeywordFilters,
} from './filter-keywords.js';
import type {
  ExtractKeywordsInput,
  ExtractKeywordsOptions,
  ExtractKeywordsResult,
  KeywordExtractionMethod,
} from './keyword-types.js';
import { resolveStopwords } from './stopwords.js';
import type { TfidfCorpus } from './tfidf-corpus.js';
import { tokenizeSource } from './tokenize-source.js';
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
  const stopwords = resolveStopwords(language, [
    ...(options.additionalStopwords ?? []),
    ...(options.stopwordsByLanguage?.[language.slice(0, 2)] ?? []),
  ]);

  const tokens = tokenizeSource(input.source, language);
  const termMap = buildDocumentTermMap(
    input.source,
    language,
    filters.maxNgram,
    tokens,
  );
  const terms = new Map(
    [...termMap.unigrams, ...termMap.ngrams].filter(([term]) =>
      isCandidate(term, stopwords),
    ),
  );

  let rawScores: Map<string, number>;
  switch (method) {
    case 'tf-idf': {
      if (options.registerInCorpus ?? true) {
        runtime.corpus.addDocument(
          input.documentId,
          input.source,
          language,
          filters.maxNgram,
        );
      }
      const totalTerms =
        countTerms(termMap.unigrams) + countTerms(termMap.ngrams);
      rawScores = new Map(
        Array.from(terms, ([term, bucket]) => [
          term,
          runtime.corpus.scoreFrequency(
            term,
            bucket.appearances.length / totalTerms,
          ),
        ]),
      );
      break;
    }
    case 'yake':
      rawScores = scoreTermsWithYake(
        tokens,
        new Map(
          Array.from(terms, ([term, bucket]) => [
            term,
            bucket.appearances.length,
          ]),
        ),
        stopwords,
      );
      break;
    default: {
      const exhaustive: never = method;
      throw new KnowledgeGraphConfigurationError(
        `Unsupported keyword method: ${String(exhaustive)}`,
      );
    }
  }

  const normalized = normalizeScores(rawScores);
  const candidates = Array.from(terms, ([canonical, { appearances }]) => ({
    keyword: {
      canonical,
      score: normalized.get(canonical) ?? 0,
      method,
      appearances,
    },
    frequency: appearances.length,
  }));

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

/** Una expresión no empieza ni termina en stopword o número. */
function isCandidate(term: string, stopwords: ReadonlySet<string>): boolean {
  if (stopwords.has(term)) {
    return false;
  }
  const parts = term.split(' ');
  return [parts[0]!, parts.at(-1)!].every(
    (part) => !stopwords.has(part) && /\p{L}/u.test(part),
  );
}
