import type { TextRange } from '@caeher/knowledge-graph-graph-model';

import type { EmbeddingProvider } from '../embedding/index.js';
import type { GraphStorageProvider } from '../graph-storage/index.js';
import type { ProcessingContext } from '../provider-context.js';
import type { Provider } from '../provider.js';
import type {
  VectorFilterScalar,
  VectorStorageProvider,
} from '../vector-storage/index.js';

export type RetrievalMode = 'vector' | 'text' | 'graph' | 'hybrid';

export type RetrievalSourceKind = 'vector' | 'text' | 'graph';

export interface RetrievalWeights {
  readonly vector?: number | undefined;
  readonly text?: number | undefined;
  readonly graph?: number | undefined;
}

/**
 * Filtro obligatorio. Un elemento es visible si sus metadatos cumplen `metadata` o,
 * cuando no declara esos campos, si procede de un documento que los cumple.
 */
export interface RetrievalAccessControl {
  readonly workspace: string;
  readonly metadata: Readonly<Record<string, VectorFilterScalar>>;
}

export interface RetrievalCitation {
  readonly documentId: string;
  readonly chunkId?: string | undefined;
  readonly textRange: TextRange;
}

export interface RetrievalHit {
  readonly nodeId: string;
  readonly text: string;
  readonly fusedScore: number;
  readonly rank: number;
  readonly sources: readonly RetrievalSourceKind[];
  readonly citation: RetrievalCitation;
  readonly explanation: string;
}

export interface RetrievalEntity {
  readonly id: string;
  readonly type: string;
  readonly label: string;
}

export interface RetrievalRelation {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly type: string;
}

export interface RetrievalFusionReport {
  readonly method: 'reciprocal-rank-fusion';
  readonly k: number;
  readonly weights: Required<RetrievalWeights>;
}

export interface RetrievalResult {
  readonly chunks: readonly RetrievalHit[];
  readonly entities: readonly RetrievalEntity[];
  readonly relations: readonly RetrievalRelation[];
  readonly evidence: readonly RetrievalCitation[];
  /** Tokens aproximados de chunks, entidades y relaciones. */
  readonly tokenCount: number;
  readonly fusion?: RetrievalFusionReport | undefined;
}

/** Almacenamientos del grafo sobre los que se recupera. */
export interface RetrievalSources {
  readonly storage: GraphStorageProvider;
  /** Sin vectores o embeddings, el modo híbrido omite esa fuente. */
  readonly vectorStorage?: VectorStorageProvider | undefined;
  readonly embedding?: EmbeddingProvider | undefined;
}

export interface RetrievalRequest {
  readonly sources: RetrievalSources;
  readonly query: string;
  readonly access: RetrievalAccessControl;
  readonly mode?: RetrievalMode | undefined;
  readonly topK?: number | undefined;
  readonly tokenBudget?: number | undefined;
  readonly graphExpansionDepth?: number | undefined;
  readonly weights?: RetrievalWeights | undefined;
}

export interface RetrievalReranker {
  rerank(
    query: string,
    hits: readonly RetrievalHit[],
    ctx: ProcessingContext,
  ): Promise<readonly RetrievalHit[]>;
}

export interface RetrievalProvider extends Provider<'retrieval'> {
  retrieve(
    request: RetrievalRequest,
    ctx: ProcessingContext,
  ): Promise<RetrievalResult>;
}
