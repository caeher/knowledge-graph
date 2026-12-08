import {
  assertNotCancelled,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import { detectLanguage } from '@caeher/knowledge-graph-provider-chunking';

import { extractKeywords } from './extract-keywords.js';
import { DEFAULT_MAX_NGRAM } from './keyword-types.js';
import type {
  ExtractKeywordsInput,
  ExtractKeywordsOptions,
  ExtractKeywordsResult,
} from './keyword-types.js';
import type {
  KeywordProvider,
  KeywordProviderOptions,
} from './keyword-provider.js';
import { TfidfCorpus } from './tfidf-corpus.js';

export function createKeywordProvider(
  options: KeywordProviderOptions = {},
): KeywordProvider {
  const {
    corpus = new TfidfCorpus(),
    defaultMethod = 'yake',
    ...defaults
  } = options;

  return {
    name: 'default-keywords',
    version: '1.0.0',
    kind: 'keyword',
    execution: 'local',
    capabilities: ['tf-idf', 'yake', 'incremental-corpus'],
    corpus,

    async extract(
      input: ExtractKeywordsInput,
      ctx: ProcessingContext,
      callOptions?: ExtractKeywordsOptions | undefined,
    ): Promise<ExtractKeywordsResult> {
      assertNotCancelled(ctx);
      const merged: ExtractKeywordsOptions = {
        ...defaults,
        ...callOptions,
      };
      return Promise.resolve(
        extractKeywords(input, { corpus, defaultMethod }, merged),
      );
    },

    registerDocument(
      documentId: string,
      source: string,
      language?: string | undefined,
    ): void {
      corpus.addDocument(
        documentId,
        source,
        language ?? detectLanguage(source),
        options.maxNgram ?? DEFAULT_MAX_NGRAM,
      );
    },

    unregisterDocument(documentId: string): boolean {
      return corpus.removeDocument(documentId);
    },
  };
}
