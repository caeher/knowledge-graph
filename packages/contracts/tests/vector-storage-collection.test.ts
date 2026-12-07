import { describe, expect, it } from 'vitest';

import {
  KnowledgeGraphConfigurationError,
  assertVectorCollectionSpacesCompatible,
  vectorCollectionSpacesCompatible,
} from '../src/index.js';

describe('vector collection space compatibility', () => {
  const base = {
    model: 'demo',
    dimensions: 3,
    metric: 'cosine',
    normalization: 'none',
  } as const;

  it('detects compatible spaces', () => {
    expect(vectorCollectionSpacesCompatible(base, { ...base })).toBe(true);
  });

  it('rejects incompatible metric', () => {
    expect(() =>
      assertVectorCollectionSpacesCompatible('docs', base, {
        ...base,
        metric: 'dot',
      }),
    ).toThrow(KnowledgeGraphConfigurationError);
  });
});
