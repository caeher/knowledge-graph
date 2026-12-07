import type { ProcessingContext } from '@knowledge-graph/contracts';
import { detectLanguage } from '@knowledge-graph/provider-chunking';

import { extractKeywords } from './extract-keywords.js';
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
  const corpus = options.corpus ?? new TfidfCorpus();
  const defaultMethod = options.defaultMethod ?? 'yake';

  const defaultFilters: Pick<
    ExtractKeywordsOptions,
    'maxKeywords' | 'minScore'
  > = {
    ...(options.maxKeywords !== undefined
      ? { maxKeywords: options.maxKeywords }
      : {}),
    ...(options.minScore !== undefined ? { minScore: options.minScore } : {}),
  };

  return {
    name: 'default-keywords',
    version: '1.0.0',
    kind: 'keyword',
    execution: 'local',
    capabilities: ['tf-idf', 'yake', 'incremental-corpus'],
    corpus,

    extract(
      input: ExtractKeywordsInput,
      _ctx: ProcessingContext,
      callOptions?: ExtractKeywordsOptions | undefined,
    ): Promise<ExtractKeywordsResult> {
      const merged: ExtractKeywordsOptions = {
        ...defaultFilters,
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
        3,
      );
    },

    unregisterDocument(documentId: string): boolean {
      return corpus.removeDocument(documentId);
    },
  };
}
