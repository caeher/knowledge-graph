import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { normalizeNodeInput } from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it } from 'vitest';

import { createSqliteGraphStorage } from '../src/index.js';
import { disposeSqliteStorage } from './helpers.js';

describe('persistencia en archivo', () => {
  it('conserva los datos al cerrar y volver a abrir', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'kg-sqlite-persist-'));
    const path = join(directory, 'graph.db');
    const ctx = createTestProcessingContext(
      `ws-persist-${crypto.randomUUID()}`,
    );
    const first = createSqliteGraphStorage({ path });
    await first.upsertNodes(
      [
        normalizeNodeInput({
          id: 'n-keep',
          type: 'entity',
          label: 'persistente',
          properties: { n: 1 },
        }),
      ],
      ctx,
    );
    await disposeSqliteStorage(first);

    const second = createSqliteGraphStorage({ path });
    const [node] = await second.getNodes(['n-keep'], ctx);
    expect(node?.label).toBe('persistente');
    expect(node?.properties['n']).toBe(1);
    expect(await second.countNodes(undefined, ctx)).toBe(1);
    await disposeSqliteStorage(second);
  });
});
