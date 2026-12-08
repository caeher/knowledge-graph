import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, expect, it } from 'vitest';

import { openGraph, technologies, update } from '../src/incremental.js';

let directory: string;
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'kg-incremental-'));
});
afterAll(() => rm(directory, { recursive: true, force: true }));

const write = (name: string, content: string) =>
  writeFile(path.join(directory, name), content);

it('solo reprocesa lo que cambia, también al volver a abrir el grafo', async () => {
  const database = path.join(directory, 'grafo.sqlite');
  await write('a.md', 'Laravel está escrito en PHP.');
  await write('b.md', 'Symfony también usa PHP.');
  {
    await using graph = openGraph(directory, database);
    expect(await update(graph)).toMatchObject({
      changes: { added: 2 },
      built: 2,
    });
    expect(await technologies(graph)).toEqual(['Laravel', 'PHP', 'Symfony']);
    await graph.nodes.add({ id: 'mio', type: 'technology', label: 'Blade' });
  }

  await using graph = openGraph(directory, database);
  expect(await update(graph)).toMatchObject({
    changes: { unchanged: 2 },
    built: 0,
  });
  await write('a.md', 'Ya solo hablo de PHP.');
  await rm(path.join(directory, 'b.md'));
  expect(await update(graph)).toMatchObject({
    changes: { updated: 1, removed: 1 },
    built: 1,
  });
  expect(await technologies(graph)).toEqual(['Blade', 'PHP']);
  const { edges } = await graph.snapshot();
  expect(edges.every(({ provenance }) => provenance.length > 0)).toBe(true);
});
