import type {
  ProcessingContext,
  Provider,
  VectorFilterScalar,
} from '@knowledge-graph/contracts';
import type {
  GraphEdge,
  GraphNode,
  TextRange,
} from '@knowledge-graph/graph-model';

export type RetrievalMode = 'vector' | 'text' | 'graph' | 'hybrid';

export type RetrievalSourceKind = 'vector' | 'text' | 'graph';

export interface RetrievalWeights {
  readonly vector?: number | undefined;
  readonly text?: number | undefined;
  readonly graph?: number | undefined;
}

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
  readonly tokenCount: number;
  readonly fusion?: RetrievalFusionReport | undefined;
}

export interface RetrievalRequest {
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

export interface SourceHit {
  readonly nodeId: string;
  readonly rank: number;
}

export interface SourceList {
  readonly source: RetrievalSourceKind;
  readonly hits: readonly SourceHit[];
  readonly nodes: ReadonlyMap<string, GraphNode>;
  readonly edges: readonly GraphEdge[];
}
