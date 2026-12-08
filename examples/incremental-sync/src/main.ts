import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { openGraph, technologies, update } from './incremental.js';

const directory = await mkdtemp(path.join(tmpdir(), 'kg-incremental-'));
try {
  await using graph = openGraph(
    directory,
    path.join(directory, 'grafo.sqlite'),
  );
  await writeFile(path.join(directory, 'a.md'), 'Laravel está escrito en PHP.');
  await writeFile(path.join(directory, 'b.md'), 'Symfony también usa PHP.');
  console.log(await update(graph), await technologies(graph));

  await rm(path.join(directory, 'b.md'));
  console.log(await update(graph), await technologies(graph));
} finally {
  await rm(directory, { recursive: true, force: true });
}
