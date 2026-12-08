import { expect, it } from 'vitest';

import {
  createPlanetsGraph,
  createPrompt,
  DOCUMENTS,
} from '../src/graphrag.js';

it('recupera fragmentos citables dentro del presupuesto', async () => {
  await using graph = await createPlanetsGraph();
  const question = '¿Cuánto dura el año de Mercurio?';
  const context = await graph.retrieve(question, { tokenBudget: 200 });
  expect(context.tokenCount).toBeLessThanOrEqual(200);
  const [first] = context.chunks;
  expect(first?.citation.documentId).toBe('mercurio');
  const range = first!.citation.textRange;
  expect(DOCUMENTS.mercurio.slice(range.start, range.end)).toBe(first!.text);
  expect(context.entities.map(({ label }) => label)).toContain('Mercurio');

  const prompt = await createPrompt(graph, question);
  expect(prompt).toContain('[1] (mercurio)');
  expect(prompt).toContain('88 días');
});
