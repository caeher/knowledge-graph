import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { normalizeNodeInput } from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it } from 'vitest';

import { createNeo4jGraphStorage } from '../src/index.js';
import {
  disposeNeo4jStorage,
  loadNeo4jTestConfig,
  neo4jAuth,
} from './helpers.js';

const config = loadNeo4jTestConfig();

describe.skipIf(config.skip)('filtros compilados', () => {
  it('filtra por propiedades anidadas sin interpolar Cypher', async () => {
    const auth = neo4jAuth();
    const storage = createNeo4jGraphStorage(auth);
    const ctx = createTestProcessingContext(`ws-filter-${crypto.randomUUID()}`);
    await storage.upsertNodes(
      [
        normalizeNodeInput({
          id: 'n-keep',
          type: 'entity',
          label: 'keep',
          properties: { nested: { n: 2 }, owner: 'safe' },
        }),
        normalizeNodeInput({
          id: 'n-drop',
          type: 'entity',
          label: 'drop',
          properties: {
            nested: { n: 9 },
            owner: "x' DETACH DELETE n //",
          },
        }),
      ],
      ctx,
    );
    const page = await storage.listNodes(
      {
        limit: 10,
        filter: {
          op: 'and',
          filters: [
            {
              op: 'eq',
              field: { scope: 'properties', path: 'nested.n' },
              value: 2,
            },
            {
              op: 'eq',
              field: { scope: 'properties', path: 'owner' },
              value: 'safe',
            },
          ],
        },
      },
      ctx,
    );
    expect(page.items.map((node) => node.id)).toEqual(['n-keep']);
    expect(await storage.countNodes(undefined, ctx)).toBe(2);
    const [stored] = await storage.getNodes(['n-drop'], ctx);
    expect(stored?.properties.owner).toBe("x' DETACH DELETE n //");
    expect(stored?.properties.nested).toEqual({ n: 9 });
    await disposeNeo4jStorage(storage);
  });
});
