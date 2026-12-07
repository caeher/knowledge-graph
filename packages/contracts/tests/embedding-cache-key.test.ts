import { describe, expect, it } from 'vitest';

import {
  buildEmbeddingResultCacheKey,
  hashEmbeddingTextForCache,
} from '../src/index.js';

describe('buildEmbeddingResultCacheKey', () => {
  it('cambia cuando cambia el tipo de texto o el contenido', async () => {
    const base = {
      providerName: 'demo',
      providerVersion: '1.0.0',
      model: 'test-model',
      textContentHash: await hashEmbeddingTextForCache('hola'),
    };
    const documentKey = await buildEmbeddingResultCacheKey({
      ...base,
      textKind: 'document',
    });
    const queryKey = await buildEmbeddingResultCacheKey({
      ...base,
      textKind: 'query',
    });
    const changedContent = await buildEmbeddingResultCacheKey({
      ...base,
      textKind: 'document',
      textContentHash: await hashEmbeddingTextForCache('otro'),
    });
    expect(documentKey).not.toEqual(queryKey);
    expect(documentKey).not.toEqual(changedContent);
  });
});
