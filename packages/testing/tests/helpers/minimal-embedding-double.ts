import {
  createDeterministicEmbeddingProvider,
  type EmbeddingProvider,
} from '@knowledge-graph/contracts';

import type { EmbeddingConformanceObservability } from '../../src/embedding/conformance.js';

export function createMinimalEmbeddingConformanceDouble(
  options: {
    readonly maxBatchSize?: number | undefined;
  } = {},
): EmbeddingProvider {
  return createDeterministicEmbeddingProvider({
    space: {
      model: 'conformance-embedding',
      dimensions: 8,
      normalization: 'l2',
    },
    maxBatchSize: options.maxBatchSize ?? 2,
    onEmbedCall(items) {
      void items;
    },
  });
}

export function createObservedEmbeddingConformanceFactory(): {
  readonly factory: {
    create(): Promise<{
      provider: EmbeddingProvider;
      observability: EmbeddingConformanceObservability;
    }>;
  };
  readonly observability: EmbeddingConformanceObservability;
} {
  const kinds: ('document' | 'query')[] = [];
  const observability: EmbeddingConformanceObservability = {
    get observedKinds() {
      return kinds;
    },
    reset() {
      kinds.length = 0;
    },
  };

  return {
    observability,
    factory: {
      async create() {
        return {
          observability,
          provider: createDeterministicEmbeddingProvider({
            space: {
              model: 'conformance-embedding',
              dimensions: 8,
              normalization: 'l2',
            },
            maxBatchSize: 2,
            onEmbedCall(items) {
              for (const item of items) {
                kinds.push(item.kind);
              }
            },
          }),
        };
      },
    },
  };
}
