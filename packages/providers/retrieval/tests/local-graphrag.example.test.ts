import { describe, expect, it } from 'vitest';

import { runLocalGraphRagExample } from '../src/example-local-graphrag.js';

describe('GraphRAG local example', () => {
  it('recupera contexto citable con providers locales', async () => {
    const context = await runLocalGraphRagExample(
      'Como cita GraphRAG las fuentes con fusion de rangos?',
    );
    expect(context.chunks.length).toBeGreaterThan(0);
    expect(context.tokenCount).toBeLessThanOrEqual(256);
    expect(context.fusion?.method).toBe('reciprocal-rank-fusion');
    for (const chunk of context.chunks) {
      expect(chunk.citation.documentId.length).toBeGreaterThan(0);
      expect(chunk.citation.textRange.end).toBeGreaterThan(
        chunk.citation.textRange.start,
      );
    }
    expect(
      context.chunks.some((chunk) => chunk.nodeId === 'chunk-secret'),
    ).toBe(false);
  });
});
