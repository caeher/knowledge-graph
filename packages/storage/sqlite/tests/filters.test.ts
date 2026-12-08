import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { normalizeNodeInput } from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it } from 'vitest';

import { createSqliteGraphStorage } from '../src/index.js';
import { disposeSqliteStorage } from './helpers.js';

describe('filtros compilados', () => {
  it('filtra por propiedades anidadas sin interpolar SQL', async () => {
    const storage = createSqliteGraphStorage();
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
          properties: { nested: { n: 9 }, owner: "x'; DROP TABLE nodes;--" },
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
    await disposeSqliteStorage(storage);
  });
});
