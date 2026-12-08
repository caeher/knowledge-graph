import {
  compareIds,
  type RetrievalSourceKind,
  type RetrievalWeights,
} from '@caeher/knowledge-graph-contracts';

import type { SourceList } from './retrieval-types.js';

export const DEFAULT_RRF_K = 60;

export const DEFAULT_RETRIEVAL_WEIGHTS: Required<RetrievalWeights> = {
  vector: 1,
  text: 1,
  graph: 1,
};

export interface FusedCandidate {
  readonly nodeId: string;
  readonly fusedScore: number;
  readonly sources: readonly RetrievalSourceKind[];
}

function weightOf(
  source: RetrievalSourceKind,
  weights: Required<RetrievalWeights>,
): number {
  switch (source) {
    case 'vector':
      return weights.vector ?? 0;
    case 'text':
      return weights.text ?? 0;
    case 'graph':
      return weights.graph ?? 0;
    default: {
      const _exhaustive: never = source;
      return _exhaustive;
    }
  }
}

/**
 * Fusiona listas por rango recíproco. No usa las puntuaciones brutas de cada
 * retriever, así no compara BM25 con coseno ni con distancias de grafo.
 */
export function fuseByReciprocalRank(
  lists: readonly SourceList[],
  weights: Required<RetrievalWeights>,
  k: number,
): readonly FusedCandidate[] {
  const scores = new Map<string, number>();
  const sources = new Map<string, RetrievalSourceKind[]>();
  for (const list of lists) {
    const weight = weightOf(list.source, weights);
    if (weight === 0) {
      continue;
    }
    for (const hit of list.hits) {
      scores.set(
        hit.nodeId,
        (scores.get(hit.nodeId) ?? 0) + weight / (k + hit.rank),
      );
      const seen = sources.get(hit.nodeId) ?? [];
      if (!seen.includes(list.source)) {
        seen.push(list.source);
      }
      sources.set(hit.nodeId, seen);
    }
  }
  return [...scores.entries()]
    .map(([nodeId, fusedScore]) => ({
      nodeId,
      fusedScore,
      sources: sources.get(nodeId) ?? [],
    }))
    .sort((left, right) => {
      if (right.fusedScore !== left.fusedScore) {
        return right.fusedScore - left.fusedScore;
      }
      return compareIds(left.nodeId, right.nodeId);
    });
}
