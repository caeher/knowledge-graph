import { createKnowledgeGraph } from '@caeher/knowledge-graph';
import { loadPlugins } from '@caeher/knowledge-graph-plugin-system';

import { createGlossaryPlugin } from './glossary-plugin.js';

await using graph = createKnowledgeGraph();
await using plugins = await loadPlugins(graph, [
  createGlossaryPlugin({
    onTerm: (term) => {
      console.log(`Nuevo término: ${term}`);
    },
  }),
]);

await graph.ingest([
  {
    title: 'Grafos',
    content: `**Nodo**: elemento de un grafo.
**Arista**: une un nodo con otro.

RDF es un modelo de grafo.`,
    origin: { uri: 'ejemplo:grafos' },
  },
  {
    title: 'Redes',
    content: 'Cada nodo de la red tiene una IP.',
    origin: { uri: 'ejemplo:redes' },
  },
]);
const { status, pipeline } = await graph.build();
if (status !== 'completed') {
  throw new Error(pipeline.errors.map(({ message }) => message).join('\n'));
}

console.log(await plugins.query().definitionOf('Nodo'));
console.log(await plugins.query().terms().limit(10).count());
console.log(await plugins.run('termUsage', { limit: 5 }));
console.log(await plugins.export('glossary'));
