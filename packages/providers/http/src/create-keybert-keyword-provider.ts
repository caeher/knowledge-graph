import type {
  ProcessingContext,
  ProviderContext,
  ProviderHealthCheckResult,
} from '@knowledge-graph/contracts';
import {
  TfidfCorpus,
  type ExtractKeywordsInput,
  type ExtractKeywordsOptions,
  type ExtractKeywordsResult,
  type KeywordProvider,
} from '@knowledge-graph/provider-keywords';

import { KgeHttpClient } from './kge-http-client.js';
import { throwIfKgeAborted } from './kge-http-errors.js';
import type { KgeTransportOptions } from './kge-transport-options.js';

export interface KeyBERTKeywordProviderOptions extends KgeTransportOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly model?: string | undefined;
  readonly defaultMethod?: 'yake' | 'tf-idf' | undefined;
  readonly corpus?: TfidfCorpus | undefined;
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

    async initialize(context: ProviderContext): Promise<void> {
      context.logger.debug('keybert keyword provider initialize');
      if (options.skipInitialize === true) {
        return;
      }
      const signal = new AbortController().signal;
      await client.loadDescriptor(signal);
    },

    async healthCheck(
      context: ProviderContext,
    ): Promise<ProviderHealthCheckResult> {
      context.logger.debug('keybert keyword provider health check');
      try {
        const signal = new AbortController().signal;
        await client.loadDescriptor(signal);
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        };
      }
    },

    extract(
      input: ExtractKeywordsInput,
      ctx: ProcessingContext,
      callOptions?: ExtractKeywordsOptions | undefined,
    ): Promise<ExtractKeywordsResult> {
      throwIfKgeAborted(ctx.signal, 'Keyword extraction aborted before send.');
      const method = callOptions?.method ?? defaultMethod;
      return client
        .extractKeywords(
          {
            documentId: input.documentId,
            source: input.source,
            ...(input.language !== undefined
              ? { language: input.language }
              : {}),
            ...(options.model !== undefined ? { model: options.model } : {}),
            options: {
              ...(callOptions?.maxKeywords !== undefined
                ? { maxKeywords: callOptions.maxKeywords }
                : {}),
              ...(callOptions?.minScore !== undefined
                ? { minScore: callOptions.minScore }
                : {}),
              method,
            },
          },
          ctx.signal,
        )
        .then((wire) => ({
          documentId: wire.documentId,
          language: wire.language,
          method: wire.method,
          keywords: wire.keywords,
        }));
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
