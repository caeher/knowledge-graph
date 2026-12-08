import type {
  ProcessingContext,
  Provider,
} from '@caeher/knowledge-graph-contracts';

import type {
  ExtractKeywordsInput,
  ExtractKeywordsOptions,
  ExtractKeywordsResult,
  KeywordExtractionMethod,
  KeywordFilterOptions,
} from './keyword-types.js';
import type { TfidfCorpus } from './tfidf-corpus.js';

/** Los filtros y stopwords son los predeterminados de cada llamada. */
export interface KeywordProviderOptions
  extends
    KeywordFilterOptions,
    Pick<
      ExtractKeywordsOptions,
      'additionalStopwords' | 'stopwordsByLanguage'
    > {
  readonly defaultMethod?: KeywordExtractionMethod | undefined;
  readonly corpus?: TfidfCorpus | undefined;
}

export interface KeywordProvider extends Provider<'keyword'> {
  readonly corpus: TfidfCorpus;

  extract(
    input: ExtractKeywordsInput,
    ctx: ProcessingContext,
    options?: ExtractKeywordsOptions | undefined,
  ): Promise<ExtractKeywordsResult>;

  registerDocument(
    documentId: string,
    source: string,
    language?: string | undefined,
  ): void;

  unregisterDocument(documentId: string): boolean;
}
