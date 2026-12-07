import type { ProcessingContext } from '@knowledge-graph/contracts';
import type { KeywordProvider } from '@knowledge-graph/provider-keywords';
import { beforeEach, describe, expect, it } from 'vitest';

export interface KeywordConformanceFactory {
  create(): KeywordProvider | Promise<KeywordProvider>;
}

export function defineKeywordConformanceSuite(
  factory: KeywordConformanceFactory,
  createContext: () => ProcessingContext,
): void {
  describe('KeywordProvider conformance', () => {
    let provider: KeywordProvider;
    let ctx: ProcessingContext;

    beforeEach(async () => {
      provider = await factory.create();
      ctx = createContext();
    });

    it('acota maxKeywords y valida apariciones', async () => {
      const source =
        'Knowledge graphs connect entities and relationships across documents in Madrid.';
      const result = await provider.extract(
        { documentId: 'kw-doc', source, language: 'en' },
        ctx,
        { maxKeywords: 5, minScore: 0, method: 'yake' },
      );
      expect(result.keywords.length).toBeLessThanOrEqual(5);
      for (const keyword of result.keywords) {
        expect(keyword.score).toBeGreaterThanOrEqual(0);
        expect(keyword.score).toBeLessThanOrEqual(1);
        for (const appearance of keyword.appearances) {
          expect(
            source.slice(appearance.range.start, appearance.range.end),
          ).toBe(appearance.surface);
        }
      }
    });
  });
}
