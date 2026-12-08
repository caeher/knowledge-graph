import {
  KnowledgeGraphConfigurationError,
  type JsonValue,
} from '@caeher/knowledge-graph-contracts';
import {
  defineStage,
  flattenStageInput,
} from '@caeher/knowledge-graph-pipeline';
import type {
  StageDefinition,
  StageInputBag,
} from '@caeher/knowledge-graph-pipeline';
import type { NormalizedSource } from '@caeher/knowledge-graph-provider-chunking';

import { extractKeywords } from './extract-keywords.js';
import type { KeywordProviderOptions } from './keyword-provider.js';
import type { ExtractKeywordsResult } from './keyword-types.js';
import { TfidfCorpus } from './tfidf-corpus.js';

export interface KeywordStageInput extends StageInputBag {
  /** Por defecto, el documento que procesa el pipeline. */
  readonly documentId?: string | undefined;
  readonly source: string;
  readonly normalized?: NormalizedSource | undefined;
}

export interface KeywordStageOutput extends StageInputBag {
  readonly keywords: ExtractKeywordsResult;
}

export function createKeywordStage(
  options: KeywordProviderOptions = {},
): StageDefinition<KeywordStageInput, KeywordStageOutput> {
  const {
    corpus = new TfidfCorpus(),
    defaultMethod = 'yake',
    ...filters
  } = options;

  return defineStage({
    id: 'keywords',
    version: '2',
    scope: 'document',
    dependsOn: ['normalize'],
    // TF-IDF depende del resto del corpus y además lo actualiza: no es reutilizable.
    storable: defaultMethod !== 'tf-idf',
    cacheConfig: {
      defaultMethod,
      // Descarta las opciones sin valor.
      filters: JSON.parse(JSON.stringify(filters)) as JsonValue,
    },
    run: async (_ctx, bag, item) => {
      const input = flattenStageInput(bag, 'normalize');
      const documentId = input.documentId ?? item?.documentId;
      if (documentId === undefined) {
        throw new KnowledgeGraphConfigurationError(
          'Keyword stage requires a document id.',
        );
      }
      const keywords = extractKeywords(
        {
          documentId,
          source: input.source,
          language: input.normalized?.detectedLanguage,
        },
        { corpus, defaultMethod },
        filters,
      );
      return { keywords };
    },
  });
}
