import { fileURLToPath } from 'node:url';

import { affectedBy, centralSymbols, createCodeGraph } from './code-graph.js';

await using graph = await createCodeGraph(
  process.argv[2] ?? fileURLToPath(new URL('../project', import.meta.url)),
);
console.log('Más centrales:', await centralSymbols(graph, 3));
if (process.argv[2] === undefined) {
  console.log('Dependen de add():', await affectedBy(graph, 'add'));
}
