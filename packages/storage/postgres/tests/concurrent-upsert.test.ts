import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { normalizeNodeInput } from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it } from 'vitest';

import { createPostgresGraphStorage } from '../src/index.js';
import {
  disposePostgresStorage,
  loadPostgresTestConfig,
  postgresUrl,
  uniqueSchema,
} from './helpers.js';

const config = loadPostgresTestConfig();

describe.skipIf(config.skip)('escrituras concurrentes', () => {
  it('dos procesos que escriben el mismo nodo no duplican ni pierden evidencia', async () => {
    const schema = uniqueSchema('kgup');
    const ctx = createTestProcessingContext(`ws-race-${crypto.randomUUID()}`);
    const url = postgresUrl();
    const first = createPostgresGraphStorage({
      poolConfig: { connectionString: url, max: 4 },
      schema,
      mergeProvenanceOnUpsert: true,
    });
    const second = createPostgresGraphStorage({
      poolConfig: { connectionString: url, max: 4 },
      schema,
      mergeProvenanceOnUpsert: true,
    });

    const left = normalizeNodeInput({
      id: 'n-shared',
      type: 'entity',
      label: 'left',
      provenance: [{ origin: 'extracted', documentId: 'doc-a', method: 'ner' }],
    });
    const right = normalizeNodeInput({
      id: 'n-shared',
      type: 'entity',
      label: 'right',
      provenance: [{ origin: 'extracted', documentId: 'doc-b', method: 'ner' }],
    });

    await Promise.all([
      first.upsertNodes([left], ctx),
      second.upsertNodes([right], ctx),
    ]);

    const [stored] = await first.getNodes(['n-shared'], ctx);
    expect(stored).toBeDefined();
    expect(await first.countNodes(undefined, ctx)).toBe(1);
    const documents = new Set(
      stored?.provenance
        .map((item) => item.documentId)
        .filter((id): id is string => id !== undefined),
    );
    expect(documents).toEqual(new Set(['doc-a', 'doc-b']));

    await disposePostgresStorage(first);
    await disposePostgresStorage(second);
  });
});
