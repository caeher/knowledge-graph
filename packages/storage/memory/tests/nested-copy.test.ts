import { normalizeNodeInput } from '@caeher/knowledge-graph-graph-model';
import { expect, it } from 'vitest';

import { createInMemoryGraphStorage } from '../src/index.js';

const noop = () => undefined;
const ctx = {
  executionId: 'e',
  workspace: { root: 'w' },
  signal: new AbortController().signal,
  logger: { debug: noop, info: noop, warn: noop, error: noop },
};

it('aísla también las propiedades anidadas, al escribir y al leer', async () => {
  const storage = createInMemoryGraphStorage();
  const nested = { tags: ['original'] };
  await storage.upsertNodes(
    [
      normalizeNodeInput({
        id: 'a',
        type: 'entity',
        label: 'A',
        properties: { nested },
      }),
    ],
    ctx,
  );
  nested.tags.push('mutado');
  const read = async () =>
    (await storage.listNodes({ limit: 1 }, ctx)).items[0]!.properties[
      'nested'
    ] as unknown as { tags: string[] };
  (await read()).tags.push('mutado');
  expect(await read()).toEqual({ tags: ['original'] });
});
