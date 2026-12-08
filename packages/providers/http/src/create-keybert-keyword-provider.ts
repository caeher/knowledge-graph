import {
  KnowledgeGraphConfigurationError,
  type ProcessingContext,
} from '@caeher/knowledge-graph-contracts';
import {
  applyKeywordFilters,
  canonicalizeTerm,
  resolveKeywordFilters,
  TfidfCorpus,
  type ExtractKeywordsInput,
  type ExtractKeywordsOptions,
  type ExtractKeywordsResult,
  type KeywordProvider,
} from '@caeher/knowledge-graph-provider-keywords';

import { KgeHttpClient } from './kge-http-client.js';
import { throwIfKgeAborted } from './kge-http-errors.js';
import type { KgeTransportOptions } from './kge-transport-options.js';

export interface KeyBERTKeywordProviderOptions extends KgeTransportOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly model?: string | undefined;
  readonly defaultMethod?: 'yake' | 'tf-idf' | undefined;
  readonly corpus?: TfidfCorpus | undefined;
  /** Pospone la negociación con el servicio a la primera llamada. */
  readonly skipInitialize?: boolean | undefined;
}

export function createKeyBERTKeywordProvider(
  options: KeyBERTKeywordProviderOptions,
): KeywordProvider {
  const providerName = options.name ?? 'keybert';
  const providerVersion = options.version ?? '0.0.0';
  const corpus = options.corpus ?? new TfidfCorpus();
  const defaultMethod = options.defaultMethod ?? 'yake';
  const client = new KgeHttpClient({
    ...options,
    providerKind: 'keyword',
    providerName,
  });

  const provider: KeywordProvider = {
    name: providerName,
    version: providerVersion,
    kind: 'keyword',
    execution: 'remote',
    capabilities: ['yake'],
    corpus,

    async initialize(): Promise<void> {
      if (options.skipInitialize !== true) {
        await client.requireOperation(
          'keywords.extract',
          new AbortController().signal,
        );
      }
    },

    healthCheck: () => client.checkHealth('keywords.extract'),

    async extract(
      input: ExtractKeywordsInput,
      ctx: ProcessingContext,
      callOptions: ExtractKeywordsOptions = {},
    ): Promise<ExtractKeywordsResult> {
      throwIfKgeAborted(ctx.signal, 'Keyword extraction aborted before send.');
      const method = callOptions.method ?? defaultMethod;
      const { keyword } = await client.requireOperation(
        'keywords.extract',
        ctx.signal,
      );
      if (keyword !== undefined && !keyword.methods.includes(method)) {
        throw new KnowledgeGraphConfigurationError(
          `Remote service does not support keyword method ${method}.`,
          { context: { methods: keyword.methods } },
        );
      }
      const language = callOptions.language ?? input.language;
      const filters = resolveKeywordFilters(callOptions);
      const stopwordsFor = (code: string) => [
        ...(callOptions.additionalStopwords ?? []),
        ...(callOptions.stopwordsByLanguage?.[code.slice(0, 2)] ?? []),
      ];
      // `undefined` no se envía: el servicio no conoce el corpus.
      const wireFilters = {
        ...filters,
        maxCorpusDocumentFrequencyRatio: undefined,
      };
      const response = await client.extractKeywords(
        {
          documentId: input.documentId,
          source: input.source,
          language,
          model: options.model,
          options: {
            ...wireFilters,
            additionalStopwords: stopwordsFor(language ?? ''),
            method,
          },
        },
        ctx.signal,
      );
      // El servicio puede no admitir todos los filtros: se garantizan aquí.
      const stopwords = new Set(
        stopwordsFor(response.language).map((word) =>
          canonicalizeTerm(word, response.language),
        ),
      );
      return {
        ...response,
        keywords: applyKeywordFilters(
          response.keywords
            .filter(
              ({ canonical }) =>
                !stopwords.has(canonicalizeTerm(canonical, response.language)),
            )
            .map((item) => ({
              keyword: item,
              frequency: item.appearances.length,
            })),
          filters,
          undefined,
          false,
        ),
      };
    },

    registerDocument(
      documentId: string,
      source: string,
      language?: string | undefined,
    ): void {
      corpus.addDocument(documentId, source, language ?? 'und', 3);
    },

    unregisterDocument(documentId: string): boolean {
      return corpus.removeDocument(documentId);
    },
  };

  return provider;
}
