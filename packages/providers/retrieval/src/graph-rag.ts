import type {
  ProcessingContext,
  RetrievalAccessControl,
  RetrievalProvider,
  RetrievalRequest,
  RetrievalResult,
  RetrievalSources,
} from '@caeher/knowledge-graph-contracts';

import {
  createRetrievalProvider,
  type CreateRetrievalProviderOptions,
} from './create-retrieval-provider.js';

export type GraphRetrieveOptions = Omit<
  RetrievalRequest,
  'query' | 'access' | 'sources'
>;

/** `retrieve()` sobre almacenamientos sueltos, sin una instancia de `core`. */
export interface GraphRag {
  readonly retrieval: RetrievalProvider;
  retrieve(
    question: string,
    options?: GraphRetrieveOptions,
  ): Promise<RetrievalResult>;
}

export interface CreateGraphRagOptions extends CreateRetrievalProviderOptions {
  readonly sources: RetrievalSources;
  readonly ctx: ProcessingContext;
  readonly access: RetrievalAccessControl;
}

export function createGraphRag(options: CreateGraphRagOptions): GraphRag {
  const { sources, ctx, access, ...providerOptions } = options;
  const retrieval = createRetrievalProvider(providerOptions);
  return {
    retrieval,
    retrieve(question, retrieveOptions = {}) {
      return retrieval.retrieve(
        { ...retrieveOptions, query: question, sources, access },
        ctx,
      );
    },
  };
}
