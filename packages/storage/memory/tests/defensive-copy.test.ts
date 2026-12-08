import { createTestProcessingContext } from '@caeher/knowledge-graph-testing';
import { normalizeNodeInput } from '@caeher/knowledge-graph-graph-model';
import { describe, expect, it } from 'vitest';

import { createInMemoryGraphStorage } from '../src/index.js';

describe('copias defensivas', () => {
  it('no altera el almacenamiento al mutar un nodo devuelto', async () => {
    const storage = createInMemoryGraphStorage();
    const ctx = createTestProcessingContext(`ws-clone-${crypto.randomUUID()}`);
    await storage.upsertNodes(
      [
        normalizeNodeInput({
          id: 'n-mut',
          type: 'entity',
          label: 'original',
          properties: { version: 1 },
        }),
      ],
      ctx,
    );
    const [returned] = await storage.getNodes(['n-mut'], ctx);
    expect(returned).toBeDefined();
    if (returned === undefined) {
      return;
    }
    const mutable = returned as unknown as {
      label: string;
      properties: { version: number };
    };
    mutable.label = 'mutated';
    mutable.properties.version = 99;

    const [stored] = await storage.getNodes(['n-mut'], ctx);
    expect(stored?.label).toBe('original');
    expect(stored?.properties.version).toBe(1);
  });
});
