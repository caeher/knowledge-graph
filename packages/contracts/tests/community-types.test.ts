import { describe, expect, it } from 'vitest';

import { isCommunityDetectionAlgorithm } from '../src/index.js';

describe('isCommunityDetectionAlgorithm', () => {
  it('accepts the builtin algorithms and rejects unknown names', () => {
    expect(isCommunityDetectionAlgorithm('louvain')).toBe(true);
    expect(isCommunityDetectionAlgorithm('label-propagation')).toBe(true);
    expect(isCommunityDetectionAlgorithm('connected-components')).toBe(true);
    expect(isCommunityDetectionAlgorithm('leiden')).toBe(false);
  });
});
