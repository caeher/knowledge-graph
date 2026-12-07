import { describe, expect, it } from 'vitest';

import {
  compareCharacterNgramJaccard,
  compareJaroWinkler,
  createEntityResolutionProvider,
} from '../src/index.js';

const javascriptDictionary = [
  {
    canonical: 'JavaScript',
    type: 'technology' as const,
    aliases: ['JavaScript', 'Javascript', 'JS', 'ECMAScript'],
  },
];

describe('createEntityResolutionProvider', () => {
  it('resolves JavaScript variants into one entity with declared aliases', () => {
    const provider = createEntityResolutionProvider({
      dictionary: javascriptDictionary,
    });
    const surfaces = [
      { surface: 'Javascript', type: 'technology' as const },
      { surface: 'JS', type: 'technology' as const },
      { surface: 'ECMAScript', type: 'technology' as const },
      { surface: 'JavaScript', type: 'technology' as const },
    ];
    const result = provider.resolve(surfaces);
    expect(result.clusters).toHaveLength(1);
    const cluster = result.clusters[0];
    expect(cluster?.canonical).toBe('JavaScript');
    expect([...(cluster?.surfaces ?? [])].sort()).toEqual(
      ['ECMAScript', 'JS', 'JavaScript', 'Javascript'].sort(),
    );
    expect(cluster?.aliases).toEqual(
      expect.arrayContaining(['ECMAScript', 'JS', 'JavaScript']),
    );
  });

  it('does not merge Java with JavaScript', () => {
    const provider = createEntityResolutionProvider({
      dictionary: javascriptDictionary,
    });
    const result = provider.resolve([
      { surface: 'Java', type: 'technology' },
      { surface: 'JavaScript', type: 'technology' },
    ]);
    expect(result.clusters).toHaveLength(2);
    const scored = provider.scorePair(
      { surface: 'Java', type: 'technology' },
      { surface: 'JavaScript', type: 'technology' },
    );
    expect(scored.fuzzyBlocked).toBe(true);
    expect(provider.decide(scored)).toBe('separate');
  });

  it('does not merge C with C++', () => {
    const provider = createEntityResolutionProvider();
    const result = provider.resolve([
      { surface: 'C', type: 'technology' },
      { surface: 'C++', type: 'technology' },
    ]);
    expect(result.clusters).toHaveLength(2);
    const scored = provider.scorePair(
      { surface: 'C', type: 'technology' },
      { surface: 'C++', type: 'technology' },
    );
    expect(scored.fuzzyBlocked).toBe(true);
  });

  it('blocks fuzzy-only merge for short acronyms without dictionary', () => {
    const provider = createEntityResolutionProvider();
    const scored = provider.scorePair(
      { surface: 'JS', type: 'technology' },
      { surface: 'Java', type: 'technology' },
    );
    expect(scored.aliasMatch).toBe(false);
    expect(scored.fuzzyBlocked).toBe(true);
    expect(provider.decide(scored)).toBe('separate');
  });

  it('produces the same clusters regardless of input order', () => {
    const provider = createEntityResolutionProvider({
      dictionary: javascriptDictionary,
    });
    const batchA = [
      { surface: 'Javascript', type: 'technology' as const },
      { surface: 'JS', type: 'technology' as const },
      { surface: 'Java', type: 'technology' as const },
      { surface: 'ECMAScript', type: 'technology' as const },
    ];
    const batchB = [...batchA].reverse();
    const clustersA = provider.resolve(batchA).clusters;
    const clustersB = provider.resolve(batchB).clusters;
    expect(clustersA).toEqual(clustersB);
    expect(clustersA).toHaveLength(2);
  });

  it('respects neverMergePairs', () => {
    const provider = createEntityResolutionProvider({
      neverMergePairs: [{ left: 'React', right: 'React Native' }],
      thresholds: {
        perType: {
          technology: { merge: 0.5, review: 0.3 },
        },
      },
    });
    const scored = provider.scorePair(
      { surface: 'React', type: 'technology' },
      { surface: 'React Native', type: 'technology' },
    );
    expect(scored.fuzzyBlocked).toBe(true);
  });

  it('generates deterministic candidate pairs with blocking', () => {
    const provider = createEntityResolutionProvider();
    const entities = [
      { surface: 'Alpha', type: 'concept' as const },
      { surface: 'Beta', type: 'concept' as const },
      { surface: 'Gamma', type: 'organization' as const },
    ];
    const pairs = provider.generateCandidatePairs(entities);
    expect(pairs.every((pair) => pair.left.type === pair.right.type)).toBe(
      true,
    );
    const again = provider.generateCandidatePairs([...entities].reverse());
    expect(again).toEqual(pairs);
  });
});

describe('fuzzy metrics', () => {
  it('scores Jaro-Winkler symmetrically in [0, 1]', () => {
    const left = 'JAVASCRIPT';
    const right = 'JAVASCRIPY';
    const forward = compareJaroWinkler(left, right);
    const reverse = compareJaroWinkler(right, left);
    expect(forward).toBe(reverse);
    expect(forward).toBeGreaterThanOrEqual(0);
    expect(forward).toBeLessThanOrEqual(1);
  });

  it('scores character n-gram Jaccard without NaN on empty inputs', () => {
    expect(compareCharacterNgramJaccard('', '')).toBe(0);
    expect(compareCharacterNgramJaccard('ab', '')).toBe(0);
    expect(Number.isNaN(compareCharacterNgramJaccard('test', 'text'))).toBe(
      false,
    );
  });
});
