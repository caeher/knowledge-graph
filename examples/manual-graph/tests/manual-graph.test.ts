import { createKnowledgeGraph } from '@caeher/knowledge-graph';
import { expect, it } from 'vitest';

import { createFrameworksGraph, writtenIn } from '../src/manual-graph.js';

it('consulta, modifica y copia un grafo hecho a mano', async () => {
  await using graph = await createFrameworksGraph();
  expect(await writtenIn(graph, 'php')).toEqual(['Laravel', 'Symfony']);

  await using copy = createKnowledgeGraph();
  await copy.import((await graph.export()).body);
  expect(await writtenIn(copy, 'php')).toEqual(['Laravel', 'Symfony']);

  // Borrar un nodo borra sus relaciones.
  await graph.nodes.remove('symfony');
  const { nodes, edges } = await graph.snapshot();
  expect(nodes).toHaveLength(4);
  expect(edges).toHaveLength(2);
  expect(
    edges.every(({ provenance }) => provenance[0]?.origin === 'manual'),
  ).toBe(true);
});
