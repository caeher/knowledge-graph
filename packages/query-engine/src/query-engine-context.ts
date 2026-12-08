import type {
  AnalyticsProvider,
  EmbeddingProvider,
  ProcessingContext,
  VectorStorageProvider,
} from '@caeher/knowledge-graph-contracts';

import type { TextSearchIndex } from './text-search-index.js';

export interface SemanticSearchDependencies {
  readonly storage: VectorStorageProvider;
  readonly embedding?: EmbeddingProvider | undefined;
  readonly ctx: ProcessingContext;
  readonly collection?: string | undefined;
}

export interface GraphQueryEngineContext {
  readonly textIndex?: TextSearchIndex | undefined;
  readonly autoSyncTextIndex?: boolean | undefined;
  readonly semantic?: SemanticSearchDependencies | undefined;
  readonly analytics?: AnalyticsProvider | undefined;
  readonly analyticsCtx?: ProcessingContext | undefined;
}
