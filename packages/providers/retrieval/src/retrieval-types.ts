import type { RetrievalSourceKind } from '@caeher/knowledge-graph-contracts';

export interface SourceHit {
  readonly nodeId: string;
  readonly rank: number;
}

/** Resultados de una fuente, de más a menos relevante. */
export interface SourceList {
  readonly source: RetrievalSourceKind;
  readonly hits: readonly SourceHit[];
}
