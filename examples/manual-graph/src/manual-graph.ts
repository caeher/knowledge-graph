import {
  createKnowledgeGraph,
  type KnowledgeGraph,
} from '@caeher/knowledge-graph';

/** Frameworks y los lenguajes en los que están escritos. */
export async function createFrameworksGraph(): Promise<KnowledgeGraph> {
  const graph = createKnowledgeGraph();
  await graph.nodes.addMany([
    { id: 'laravel', type: 'technology', label: 'Laravel' },
    { id: 'symfony', type: 'technology', label: 'Symfony' },
    { id: 'django', type: 'technology', label: 'Django' },
    { id: 'php', type: 'technology', label: 'PHP', properties: { year: 1995 } },
    { id: 'python', type: 'technology', label: 'Python' },
  ]);
  await graph.edges.addMany([
    { source: 'laravel', target: 'php', type: 'WRITTEN_IN' },
    { source: 'symfony', target: 'php', type: 'WRITTEN_IN' },
    { source: 'django', target: 'python', type: 'WRITTEN_IN' },
    { source: 'laravel', target: 'symfony', type: 'DEPENDS_ON' },
  ]);
  return graph;
}

/** Nombres de los frameworks escritos en un lenguaje. */
export async function writtenIn(
  graph: KnowledgeGraph,
  language: string,
): Promise<string[]> {
  const { nodes } = await graph
    .query()
    .nodes({ ids: [language] })
    .relationships(['WRITTEN_IN'])
    .neighbors({ direction: 'in' })
    .execute();
  return nodes
    .filter(({ id }) => id !== language)
    .map(({ label }) => label)
    .sort();
}
