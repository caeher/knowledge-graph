import type {
  EntityProvider,
  ProcessingContext,
} from '@knowledge-graph/contracts';
import { beforeEach, describe, expect, it } from 'vitest';

export interface EntityConformanceFactory {
  create(): EntityProvider | Promise<EntityProvider>;
}

export function defineEntityConformanceSuite(
  factory: EntityConformanceFactory,
  createContext: () => ProcessingContext,
): void {
  describe('EntityProvider conformance', () => {
    let provider: EntityProvider;
    let ctx: ProcessingContext;

    beforeEach(async () => {
      provider = await factory.create();
      ctx = createContext();
    });

    it('emite menciones con rangos verificables en el texto', async () => {
      const text = 'Microsoft builds knowledge graph systems in Madrid.';
      const result = await provider.extract(
        {
          documentId: 'doc-entity',
          chunkId: 'chunk-0',
          text,
          chunkRange: { start: 0, end: text.length },
        },
        ctx,
      );
      expect(result.documentId).toBe('doc-entity');
      for (const mention of result.mentions) {
        expect(mention.confidence).toBeGreaterThanOrEqual(0);
        expect(mention.confidence).toBeLessThanOrEqual(1);
        expect(text.slice(mention.range.start, mention.range.end)).toBe(
          mention.text,
        );
        expect(mention.provider).toBe(provider.name);
      }
    });

    it('respeta el esquema de tipos permitidos', async () => {
      const text = 'Microsoft and Madrid';
      const result = await provider.extract(
        {
          documentId: 'doc-schema',
          chunkId: 'chunk-0',
          text,
          chunkRange: { start: 0, end: text.length },
        },
        ctx,
        { schema: { allowedTypes: ['organization'] } },
      );
      for (const mention of result.mentions) {
        expect(mention.type).toBe('organization');
      }
    });
  });
}
