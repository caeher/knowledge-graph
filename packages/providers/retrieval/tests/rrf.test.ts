import { describe, expect, it } from 'vitest';

import { fuseByReciprocalRank } from '../src/rrf.js';
import type { SourceList } from '../src/retrieval-types.js';

function list(
  source: SourceList['source'],
  ids: readonly string[],
): SourceList {
  return {
    source,
    hits: ids.map((nodeId, index) => ({ nodeId, rank: index + 1 })),
    nodes: new Map(),
    edges: [],
  };
}

describe('reciprocal rank fusion', () => {
  it('fusiona por rango y no por puntuaciones de escalas distintas', () => {
    const vector = list('vector', ['a', 'b', 'c']);
    const text = list('text', ['b']);
    const fused = fuseByReciprocalRank(
      [vector, text],
      { vector: 1, text: 1, graph: 0 },
      60,
    );
    expect(fused.map((item) => item.nodeId)).toEqual(['b', 'a', 'c']);
    expect(fused[0]?.sources).toEqual(['vector', 'text']);
    const scoreB = 1 / (60 + 2) + 1 / (60 + 1);
    const scoreA = 1 / (60 + 1);
    expect(fused[0]?.fusedScore).toBeCloseTo(scoreB);
    expect(fused[1]?.fusedScore).toBeCloseTo(scoreA);
  });

  it('respeta pesos configurables sin usar scores brutos', () => {
    const vector = list('vector', ['a', 'b']);
    const text = list('text', ['b', 'a']);
    const fused = fuseByReciprocalRank(
      [vector, text],
      { vector: 0, text: 1, graph: 0 },
      60,
    );
    expect(fused.map((item) => item.nodeId)).toEqual(['b', 'a']);
  });
});
