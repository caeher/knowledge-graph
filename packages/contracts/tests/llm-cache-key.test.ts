import { describe, expect, it } from 'vitest';

import { buildLlmResultCacheKey } from '../src/index.js';

describe('buildLlmResultCacheKey', () => {
  it('includes prompt template version in the hashed key material', async () => {
    const base = {
      providerName: 'recorded',
      providerVersion: '1.0.0',
      model: 'demo',
      documentContentHash: 'abc',
      schemaFingerprint: 'schema-v1',
    };

    const v1 = await buildLlmResultCacheKey({
      ...base,
      promptTemplate: { id: 'extract-entities', version: '1' },
    });
    const v2 = await buildLlmResultCacheKey({
      ...base,
      promptTemplate: { id: 'extract-entities', version: '2' },
    });

    expect(v1).not.toBe(v2);
  });
});
