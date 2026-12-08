import { createKnowledgeGraph } from '@caeher/knowledge-graph';

import { createFrameworksGraph, writtenIn } from './manual-graph.js';

await using graph = await createFrameworksGraph();
console.log('Escritos en PHP:', await writtenIn(graph, 'php'));

const { body } = await graph.export();
await using copy = createKnowledgeGraph();
await copy.import(body);
console.log('Nodos en la copia:', await copy.query().count());
