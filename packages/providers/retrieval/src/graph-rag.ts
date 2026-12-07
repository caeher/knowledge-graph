import type { ProcessingContext } from '@knowledge-graph/contracts';
import type { GraphQueryEngine } from '@knowledge-graph/query-engine';

import { createRetrievalProvider } from './create-retrieval-provider.js';
import type {
  RetrievalAccessControl,
  RetrievalMode,
  RetrievalProvider,
  RetrievalRequest,
  RetrievalReranker,
  RetrievalResult,
  RetrievalWeights,
} from './retrieval-types.js';

export interface GraphRetrieveOptions {
  readonly mode?: RetrievalMode | undefined;
  readonly topK?: number | undefined;
  readonly tokenBudget?: number | undefined;
  readonly graphExpansionDepth?: number | undefined;
  readonly weights?: RetrievalWeights | undefined;
}

/**
 * Fachada `graph.retrieve()` sobre un motor de consultas, sin acoplar `core`.
 * El presupuesto de tokens limita chunks, entidades, relaciones y evidencia.
 */
export interface GraphRag {
  readonly retrieval: RetrievalProvider;
  retrieve(
    question: string,
    options?: GraphRetrieveOptions,
  ): Promise<RetrievalResult>;
}

export interface CreateGraphRagOptions {
  readonly engine: GraphQueryEngine;
  readonly ctx: ProcessingContext;
  readonly access: RetrievalAccessControl;
  readonly reranker?: RetrievalReranker | undefined;
  readonly rrfK?: number | undefined;
  readonly defaultWeights?: RetrievalWeights | undefined;
}

export function createGraphRag(options: CreateGraphRagOptions): GraphRag {
  const retrieval = createRetrievalProvider({
    engine: options.engine,
    ...(options.reranker === undefined ? {} : { reranker: options.reranker }),
    ...(options.rrfK === undefined ? {} : { rrfK: options.rrfK }),
    ...(options.defaultWeights === undefined
      ? {}
      : { defaultWeights: options.defaultWeights }),
  });
  return {
    retrieval,
    retrieve(question, retrieveOptions = {}) {
      const request: RetrievalRequest = {
        query: question,
        access: options.access,
        ...(retrieveOptions.mode === undefined
          ? {}
          : { mode: retrieveOptions.mode }),
        ...(retrieveOptions.topK === undefined
          ? {}
          : { topK: retrieveOptions.topK }),
        ...(retrieveOptions.tokenBudget === undefined
          ? {}
          : { tokenBudget: retrieveOptions.tokenBudget }),
        ...(retrieveOptions.graphExpansionDepth === undefined
          ? {}
          : { graphExpansionDepth: retrieveOptions.graphExpansionDepth }),
        ...(retrieveOptions.weights === undefined
          ? {}
          : { weights: retrieveOptions.weights }),
      };
      return retrieval.retrieve(request, options.ctx);
    },
  };
}
