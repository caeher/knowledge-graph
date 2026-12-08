import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

import {
  affectedBy,
  centralSymbols,
  createCodeGraph,
} from '../src/code-graph.js';

it('sigue las llamadas entre archivos', async () => {
  await using graph = await createCodeGraph(
    fileURLToPath(new URL('../project', import.meta.url)),
  );
  expect(await affectedBy(graph, 'add')).toEqual(['checkout', 'total']);
  expect(await affectedBy(graph, 'checkout')).toEqual([]);
  expect(await centralSymbols(graph, 3)).toHaveLength(3);
  const { edges } = await graph.snapshot();
  expect(
    edges.every(({ provenance }) => provenance[0]?.documentId !== undefined),
  ).toBe(true);
});
