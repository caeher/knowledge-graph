import {
  normalizeEdgeInput,
  normalizeNodeInput,
} from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it, vi } from 'vitest';

import { collectNeighborEdgeIds } from '../src/neighbor-index.js';
import {
  createEmptyWorkspace,
  upsertEdgeInWorkspace,
  upsertNodeInWorkspace,
} from '../src/workspace-state.js';

describe('índices de adyacencia', () => {
  it('resuelve vecinos sin recorrer todas las aristas del grafo', () => {
    const state = createEmptyWorkspace();
    upsertNodeInWorkspace(
      state,
      normalizeNodeInput({ id: 'n-hub', type: 'entity', label: 'Hub' }),
    );
    upsertNodeInWorkspace(
      state,
      normalizeNodeInput({ id: 'n-leaf', type: 'entity', label: 'Leaf' }),
    );
    upsertEdgeInWorkspace(
      state,
      normalizeEdgeInput({
        id: 'e-relevant',
        source: 'n-hub',
        target: 'n-leaf',
        type: 'link',
      }),
    );
    for (let index = 0; index < 200; index += 1) {
      const source = `n-noise-${String(index)}`;
      const target = `n-noise-${String(index)}-b`;
      upsertNodeInWorkspace(
        state,
        normalizeNodeInput({ id: source, type: 'entity', label: source }),
      );
      upsertNodeInWorkspace(
        state,
        normalizeNodeInput({ id: target, type: 'entity', label: target }),
      );
      upsertEdgeInWorkspace(
        state,
        normalizeEdgeInput({
          id: `e-noise-${String(index)}`,
          source,
          target,
          type: 'noise',
        }),
      );
    }

    const edgeValuesSpy = vi.spyOn(state.edges, 'values');
    const ids = collectNeighborEdgeIds(state, 'n-hub', 'out');
    edgeValuesSpy.mockRestore();

    expect(ids).toEqual(['e-relevant']);
    expect(edgeValuesSpy).not.toHaveBeenCalled();
  });
});
