import { fileURLToPath } from 'node:url';

import { createNotesGraph, listNotes } from './notes-graph.js';

const directory =
  process.argv[2] ?? fileURLToPath(new URL('../vault', import.meta.url));
await using graph = await createNotesGraph(directory);
for (const { title, backlinks } of await listNotes(graph)) {
  console.log(`${title}: ${String(backlinks.length)} enlaces entrantes`);
  for (const fragment of backlinks) {
    console.log(`  ${fragment}`);
  }
}
