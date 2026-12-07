import { defineStage } from '@knowledge-graph/pipeline';
import type { StageDefinition, StageInputBag } from '@knowledge-graph/pipeline';
import type { NormalizedSource } from '@knowledge-graph/provider-chunking';

import { extractKeywords } from './extract-keywords.js';
import type { ExtractKeywordsResult } from './keyword-types.js';
import type { KeywordProviderOptions } from './keyword-provider.js';
import { TfidfCorpus } from './tfidf-corpus.js';

export interface KeywordStageInput extends StageInputBag {
  readonly documentId: string;
  readonly source: string;
  readonly normalized?: NormalizedSource | undefined;
}

export interface KeywordStageOutput extends StageInputBag {
  readonly keywords: ExtractKeywordsResult;
}

const sharedCorpus = new TfidfCorpus();

export function createKeywordStage(
  options: KeywordProviderOptions = {},
): StageDefinition<KeywordStageInput, KeywordStageOutput> {
  const corpus = options.corpus ?? sharedCorpus;
  const defaultMethod = options.defaultMethod ?? 'yake';

  return defineStage({
    id: 'keywords',
    version: '1',
    scope: 'document',
    dependsOn: ['normalize'],
    cacheConfig: {
      defaultMethod,
      ...(options.maxKeywords !== undefined
        ? { maxKeywords: options.maxKeywords }
        : {}),
      ...(options.minScore !== undefined ? { minScore: options.minScore } : {}),
    },
    run: async (_ctx, input) => {
      const language = input.normalized?.detectedLanguage;
      const keywords = extractKeywords(
        {
          documentId: input.documentId,
          source: input.source,
          ...(language !== undefined ? { language } : {}),
        },
        { corpus, defaultMethod },
        {
          ...(options.maxKeywords !== undefined
            ? { maxKeywords: options.maxKeywords }
            : {}),
          ...(options.minScore !== undefined
            ? { minScore: options.minScore }
            : {}),
        },
      );
      return { keywords };
    },
  });
}
