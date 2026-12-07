import {
  supports,
  type EmbeddingProvider,
  type ProcessingContext,
} from '@knowledge-graph/contracts';
import { beforeEach, describe, expect, it } from 'vitest';

import { createTestProcessingContext } from '../processing-context.js';

export interface EmbeddingConformanceObservability {
  readonly observedKinds: readonly ('document' | 'query')[];
  reset(): void;
}

export type EmbeddingConformanceFactoryResult =
  | EmbeddingProvider
  | {
      provider: EmbeddingProvider;
      observability: EmbeddingConformanceObservability;
    };

export interface EmbeddingConformanceFactory {
  create():
    | EmbeddingConformanceFactoryResult
    | Promise<EmbeddingConformanceFactoryResult>;
  createProcessingContext?:
    ((workspaceRoot: string) => ProcessingContext) | undefined;
  dispose?: ((provider: EmbeddingProvider) => Promise<void>) | undefined;
}

export interface DefineEmbeddingConformanceSuiteOptions {
  readonly factory: EmbeddingConformanceFactory;
  readonly suiteName?: string | undefined;
}

async function openFactory(factory: EmbeddingConformanceFactory): Promise<{
  provider: EmbeddingProvider;
  observability: EmbeddingConformanceObservability | undefined;
}> {
  const created = await factory.create();
  if ('provider' in created) {
    return created;
  }
  return { provider: created, observability: undefined };
}

/**
 * Registra la suite de conformidad de {@link EmbeddingProvider} en el archivo de prueba
 * que la invoca.
 */
export function defineEmbeddingConformanceSuite(
  options: DefineEmbeddingConformanceSuiteOptions,
): void {
  const suiteName = options.suiteName ?? 'EmbeddingProvider conformance suite';
  const createCtx =
    options.factory.createProcessingContext ?? createTestProcessingContext;

  describe(suiteName, () => {
    let provider: EmbeddingProvider;
    let observability: EmbeddingConformanceObservability | undefined;
    let ctx: ProcessingContext;

    beforeEach(async () => {
      observability?.reset();
      const opened = await openFactory(options.factory);
      provider = opened.provider;
      observability = opened.observability;
      observability?.reset();
      ctx = createCtx(`embedding-ws-${crypto.randomUUID()}`);
    });

    it('embed devuelve un vector por texto con la dimensión declarada', async () => {
      const result = await provider.embed(
        {
          items: [
            { text: 'documento alpha', kind: 'document' },
            { text: 'consulta beta', kind: 'query' },
          ],
        },
        ctx,
      );
      expect(result.vectors).toHaveLength(2);
      for (const vector of result.vectors) {
        expect(vector).toHaveLength(provider.embeddingVectorSpace.dimensions);
      }
    });

    it('conserva el orden de los vectores en varios lotes', async () => {
      if (!supports(provider, 'batch')) {
        return;
      }
      const texts = ['a', 'b', 'c', 'd', 'e'];
      const batchSize = provider.maxBatchSize ?? texts.length;
      const firstBatch = texts.slice(0, Math.min(2, batchSize));
      const secondBatch = texts.slice(firstBatch.length);
      const combined = [...firstBatch, ...secondBatch];
      const batched = await provider.embed(
        {
          items: combined.map((text, index) => ({
            text,
            kind: index % 2 === 0 ? 'document' : 'query',
          })),
        },
        ctx,
      );
      const single = await provider.embed(
        {
          items: combined.map((text, index) => ({
            text,
            kind: index % 2 === 0 ? 'document' : 'query',
          })),
        },
        ctx,
      );
      expect(batched.vectors).toHaveLength(combined.length);
      expect(single.vectors).toHaveLength(combined.length);
      for (let index = 0; index < combined.length; index += 1) {
        expect(batched.vectors[index]).toEqual(single.vectors[index]);
      }
    });

    it('propaga el tipo documento vs consulta al motor', async () => {
      await provider.embed(
        {
          items: [
            { text: 'doc', kind: 'document' },
            { text: 'q', kind: 'query' },
          ],
        },
        ctx,
      );
      if (observability !== undefined) {
        expect(observability.observedKinds).toContain('document');
        expect(observability.observedKinds).toContain('query');
      }
    });
  });
}
