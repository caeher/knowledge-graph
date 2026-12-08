import type { EmbeddingInputItem } from '@caeher/knowledge-graph-contracts';

import { expect } from '../expect.js';
import { requires, rule, type KindSpec } from '../rule.js';

const item = (
  text: string,
  kind: EmbeddingInputItem['kind'] = 'document',
): EmbeddingInputItem => ({ text, kind });

export const embeddingSpec: KindSpec<'embedding'> = {
  operation: ({ provider }, ctx) =>
    provider.embed({ items: [item('operación')] }, ctx),
  rules: [
    rule(
      'dimensions',
      'devuelve un vector finito por texto con la dimensión declarada',
      async ({ provider, workspaceA }) => {
        const { vectors, model } = await provider.embed(
          { items: [item('documento alfa'), item('consulta beta', 'query')] },
          workspaceA,
        );
        expect(vectors).toHaveLength(2);
        expect(model.length, 'model length').toBeGreaterThan(0);
        for (const vector of vectors) {
          expect(vector).toHaveLength(provider.embeddingVectorSpace.dimensions);
          expect(vector.every(Number.isFinite), 'finite values').toBe(true);
        }
      },
    ),
    rule(
      'batch',
      'un lote conserva el orden y da los mismos vectores que cada texto por separado',
      async ({ provider, workspaceA }) => {
        requires(provider, 'batch');
        const items = ['a', 'b', 'c', 'd', 'e']
          .slice(0, provider.maxBatchSize)
          .map((text, index) =>
            item(text, index % 2 === 0 ? 'document' : 'query'),
          );
        const batched = await provider.embed({ items }, workspaceA);
        expect(batched.vectors).toHaveLength(items.length);
        for (const [index, one] of items.entries()) {
          const single = await provider.embed({ items: [one] }, workspaceA);
          for (const [axis, value] of single.vectors[0]!.entries()) {
            expect(
              batched.vectors[index]![axis],
              `text ${String(index)}, axis ${String(axis)}`,
            ).toBeCloseTo(value, 4);
          }
        }
      },
    ),
    rule(
      'text-kind',
      'distingue documentos de consultas ante el motor',
      async ({ provider, workspaceA, options }) => {
        await provider.embed(
          { items: [item('doc'), item('q', 'query')] },
          workspaceA,
        );
        if (options.observedKinds !== undefined) {
          expect(options.observedKinds()).toContain('document');
          expect(options.observedKinds()).toContain('query');
        }
      },
    ),
  ],
};
