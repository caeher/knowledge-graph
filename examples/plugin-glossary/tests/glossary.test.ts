import { createKnowledgeGraph } from '@caeher/knowledge-graph';
import { loadPlugins } from '@caeher/knowledge-graph-plugin-system';
import { expect, it, vi } from 'vitest';

import { createGlossaryPlugin } from '../src/glossary-plugin.js';

const DOCUMENT = {
  title: 'Grafos',
  content: `**Nodo**: elemento de un grafo.
**Arista**: une un nodo con otro.

RDF es un modelo.`,
  origin: { uri: 'prueba:grafos' },
};

it('usa todos los puntos de extensión y los retira', async () => {
  const onTerm = vi.fn();
  await using graph = createKnowledgeGraph();
  const plugins = await loadPlugins(graph, [
    createGlossaryPlugin({ maxTermLength: 10, onTerm }),
  ]);
  await graph.ingest([DOCUMENT]);
  const report = await graph.build();
  expect(report.status).toBe('completed');

  // Etapa, evento, provider de palabras clave y relaciones con su evidencia.
  expect(onTerm.mock.calls.flat().sort()).toEqual(['Arista', 'Nodo']);
  const snapshot = await graph.snapshot();
  expect(
    snapshot.nodes.filter(({ type }) => type === 'keyword').length,
  ).toBeGreaterThan(0);
  const defines = snapshot.edges.filter(({ type }) => type === 'DEFINES_TERM');
  expect(defines).toHaveLength(2);
  const [evidence] = defines[0]!.provenance;
  expect(
    DOCUMENT.content.slice(
      evidence!.textRange!.start,
      evidence!.textRange!.end,
    ),
  ).toMatch(/^\*\*/);

  // Consulta, algoritmo y serializador.
  expect(await plugins.query().definitionOf('Nodo')).toBe(
    'elemento de un grafo.',
  );
  const limitedTerms = plugins.query().limit(1).terms();
  expect((await limitedTerms.execute()).nodes).toHaveLength(1);
  // count() devuelve el total de coincidencias, sin paginación.
  expect(await limitedTerms.count()).toBe(2);
  expect(await plugins.run('termUsage')).toEqual([
    { term: 'Arista', documents: 1 },
    { term: 'Nodo', documents: 1 },
  ]);
  expect(await plugins.export('glossary')).toBe(
    '**Arista**: une un nodo con otro.\n**Nodo**: elemento de un grafo.',
  );

  // Tipo y validador.
  const term = { id: 'x', type: 'term', label: 'Grafo' };
  await expect(graph.nodes.add(term)).rejects.toThrow(/needs a definition/);
  const long = {
    ...term,
    label: 'Grafo dirigido',
    properties: { definition: 'Con sentido.' },
  };
  await expect(graph.nodes.add(long)).rejects.toThrow(/exceeds 10/);

  await plugins.unload('glossary');
  await graph.nodes.add(term);
  expect(onTerm).toHaveBeenCalledTimes(2);
  expect(graph.providers.list('keyword')).toEqual([]);
  // Sin la etapa, sus términos se quedan sin evidencia y desaparecen al construir.
  await graph.build();
  expect(
    (await graph.snapshot()).edges.filter(
      ({ type }) => type === 'DEFINES_TERM',
    ),
  ).toEqual([]);
});
