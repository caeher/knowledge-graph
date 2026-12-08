import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

import { createNotesGraph, listNotes } from '../src/notes-graph.js';

it('convierte los enlaces entre notas en relaciones con su cita', async () => {
  await using graph = await createNotesGraph(
    fileURLToPath(new URL('../vault', import.meta.url)),
  );
  const notes = new Map(
    (await listNotes(graph)).map(({ title, backlinks }) => [title, backlinks]),
  );
  expect(notes.get('Grafos')).toHaveLength(2);
  expect(notes.get('Grafos')).toContainEqual(
    expect.stringContaining('[[Grafos'),
  );
  expect(notes.get('Nodos')).toHaveLength(1);

  const { nodes, edges } = await graph.snapshot();
  expect(nodes.map(({ label }) => label)).toContain('Aristas');
  expect(edges.filter(({ type }) => type === 'REFERENCES')).toHaveLength(4);
  expect(edges.every(({ provenance }) => provenance.length > 0)).toBe(true);
});
