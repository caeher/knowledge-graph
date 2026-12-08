import type {
  EmbeddingVectorSpace,
  VectorCollectionVectorSpace,
} from '@caeher/knowledge-graph-contracts';

/** Tipos de nodo indexados en el almacenamiento vectorial. */
export type VectorIndexedNodeKind = 'chunk' | 'entity' | 'concept';

export interface VectorIndexItem {
  readonly id: string;
  readonly text: string;
  readonly nodeKind: VectorIndexedNodeKind;
  readonly documentId?: string | undefined;
}

export interface VectorIndexReport {
  readonly collection: string;
  readonly indexed: number;
  readonly embeddingCalls: number;
  readonly cacheHits: number;
  readonly uniqueTextsEmbedded: number;
}

export interface VectorReindexOptions {
  readonly items: readonly VectorIndexItem[];
  readonly embeddingProviderName?: string | undefined;
  readonly signal?: AbortSignal | undefined;
}

export interface VectorReindexReport extends VectorIndexReport {
  readonly reindexId: string;
  readonly resumed: boolean;
  readonly previousCollection: string;
  readonly stagingCollection: string;
}

export interface VectorIndexWorkspaceState {
  readonly activeCollection: string;
  readonly activeVectorSpace: VectorCollectionVectorSpace;
  readonly pendingReindex?: VectorReindexPendingState | undefined;
}

export interface VectorReindexPendingState {
  readonly reindexId: string;
  readonly stagingCollection: string;
  readonly targetCollection: string;
  readonly targetVectorSpace: VectorCollectionVectorSpace;
  readonly processedIds: readonly string[];
  readonly totalItems: number;
}

export interface EnsureActiveCollectionResult {
  readonly collection: string;
  readonly vectorSpace: VectorCollectionVectorSpace;
  readonly embeddingSpace: EmbeddingVectorSpace;
}
