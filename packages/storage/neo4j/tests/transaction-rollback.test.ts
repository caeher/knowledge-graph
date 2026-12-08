import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import {
  normalizeEdgeInput,
  normalizeNodeInput,
} from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it } from 'vitest';

import { createNeo4jGraphStorage } from '../src/index.js';
import {
  disposeNeo4jStorage,
  loadNeo4jTestConfig,
  neo4jAuth,
} from './helpers.js';

const config = loadNeo4jTestConfig();

describe.skipIf(config.skip)('transacciones Neo4j', () => {
  it('deja el grafo intacto tras rollback de una transacción fallida', async () => {
    const storage = createNeo4jGraphStorage(neo4jAuth());
    const ctx = createTestProcessingContext(`ws-tx-${crypto.randomUUID()}`);
    await storage.upsertNodes(
      [
        normalizeNodeInput({ id: 'n-a', type: 'entity', label: 'A' }),
        normalizeNodeInput({ id: 'n-b', type: 'entity', label: 'B' }),
      ],
      ctx,
    );
    await storage.upsertEdges(
      [
        normalizeEdgeInput({
          id: 'e-ab',
          source: 'n-a',
          target: 'n-b',
          type: 'link',
        }),
      ],
      ctx,
    );

    const tx = await storage.beginTransaction(undefined, ctx);
    await storage.upsertNodes(
      [normalizeNodeInput({ id: 'n-a', type: 'entity', label: 'mutated' })],
      ctx,
    );
    await storage.deleteEdges(['e-ab'], ctx);
    await storage.upsertNodes(
      [normalizeNodeInput({ id: 'n-c', type: 'entity', label: 'C' })],
      ctx,
    );

    try {
      throw new Error('operación simulada fallida');
    } catch {
      await tx.rollback();
    }

    const [nodeA] = await storage.getNodes(['n-a'], ctx);
    const [nodeC] = await storage.getNodes(['n-c'], ctx);
    const [edge] = await storage.getEdges(['e-ab'], ctx);
    expect(nodeA?.label).toBe('A');
    expect(nodeC).toBeUndefined();
    expect(edge?.id).toBe('e-ab');
    expect(await storage.countNodes(undefined, ctx)).toBe(2);
    expect(await storage.countEdges(undefined, ctx)).toBe(1);
    await disposeNeo4jStorage(storage);
  });
});
