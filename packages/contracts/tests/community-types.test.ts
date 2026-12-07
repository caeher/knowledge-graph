import { describe, expect, it } from 'vitest';

import {
  isCommunityDetectionAlgorithm,
  isCommunityNamingMethod,
  isCommunityQualityFunction,
} from '../src/index.js';

describe('community contract guards', () => {
  it('accepts the builtin algorithms and rejects unknown names', () => {
    expect(isCommunityDetectionAlgorithm('louvain')).toBe(true);
    expect(isCommunityDetectionAlgorithm('leiden')).toBe(true);
    expect(isCommunityDetectionAlgorithm('label-propagation')).toBe(true);
    expect(isCommunityDetectionAlgorithm('connected-components')).toBe(true);
    expect(isCommunityDetectionAlgorithm('girvan-newman')).toBe(true);
    expect(isCommunityDetectionAlgorithm('walktrap')).toBe(false);
  });

  it('accepts modularity and cpm quality functions', () => {
    expect(isCommunityQualityFunction('modularity')).toBe(true);
    expect(isCommunityQualityFunction('cpm')).toBe(true);
    expect(isCommunityQualityFunction('surprise')).toBe(false);
  });

  it('accepts keywords and llm naming methods', () => {
    expect(isCommunityNamingMethod('keywords')).toBe(true);
    expect(isCommunityNamingMethod('llm')).toBe(true);
    expect(isCommunityNamingMethod('manual')).toBe(false);
  });
});
