import { KnowledgeGraphUnsupportedCapabilityError } from '@knowledge-graph/contracts';
import { normalizeNodeInput } from '@knowledge-graph/graph-model';
import { describe, expect, it } from 'vitest';

import { createTestProcessingContext } from '../src/processing-context.js';
import { createMinimalGraphStorageDouble } from './helpers/minimal-graph-storage-double.js';

describe('graph storage capability enforcement', () => {
  it('rechaza transacciones cuando la capacidad no está declarada', async () => {
    const provider = createMinimalGraphStorageDouble({ capabilities: [] });
    const ctx = createTestProcessingContext('ws-no-tx');
    await expect(
      provider.beginTransaction(undefined, ctx),
    ).rejects.toBeInstanceOf(KnowledgeGraphUnsupportedCapabilityError);
  });

  it('detecta implementaciones que declaran transacciones sin revertir', async () => {
    const provider = createMinimalGraphStorageDouble();
    const broken: typeof provider = {
      ...provider,
      async beginTransaction(options, ctx) {
        const tx = await provider.beginTransaction(options, ctx);
        return {
          commit: tx.commit,
          rollback: async () => {},
        };
      },
    };
    const ctx = createTestProcessingContext('ws-broken-tx');
    await broken.upsertNodes(
      [normalizeNodeInput({ id: 'n-broken', type: 'entity', label: 'base' })],
      ctx,
    );
    const tx = await broken.beginTransaction(undefined, ctx);
    await broken.upsertNodes(
      [
        normalizeNodeInput({
          id: 'n-broken',
          type: 'entity',
          label: 'mutated',
        }),
      ],
      ctx,
    );
    await tx.rollback();
    const [node] = await broken.getNodes(['n-broken'], ctx);
    expect(node?.label).toBe('mutated');
  });
});
