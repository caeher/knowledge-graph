import type { Community } from '@knowledge-graph/graph-model';
import { describe, expect, it } from 'vitest';

import { matchCommunityIdentities } from '../src/index.js';

function community(id: string, memberNodeIds: readonly string[]): Community {
  return {
    id,
    memberNodeIds,
    properties: {},
    metadata: {},
  };
}

describe('matchCommunityIdentities', () => {
  it('keeps the id when members barely change (match)', () => {
    const previous = [
      community('alpha', ['a', 'b', 'c']),
      community('beta', ['d', 'e']),
    ];
    const incoming = [
      { id: 'n1', memberNodeIds: ['a', 'b', 'c', 'x'] },
      { id: 'n2', memberNodeIds: ['d', 'e'] },
    ];
    const result = matchCommunityIdentities(incoming, previous);
    expect(result.find((item) => item.incomingId === 'n1')).toMatchObject({
      stableId: 'alpha',
      kind: 'match',
    });
    expect(result.find((item) => item.incomingId === 'n2')).toMatchObject({
      stableId: 'beta',
      kind: 'match',
    });
  });

  it('assigns the previous id to the larger overlap on a split', () => {
    const previous = [community('alpha', ['a', 'b', 'c', 'd', 'e', 'f'])];
    const incoming = [
      { id: 'left', memberNodeIds: ['a', 'b', 'c', 'd'] },
      { id: 'right', memberNodeIds: ['e', 'f'] },
    ];
    const result = matchCommunityIdentities(incoming, previous);
    expect(result.find((item) => item.incomingId === 'left')).toMatchObject({
      stableId: 'alpha',
      kind: 'match',
    });
    expect(result.find((item) => item.incomingId === 'right')).toMatchObject({
      stableId: 'right',
      kind: 'split',
    });
  });

  it('keeps the highest-overlap previous id on a union', () => {
    const previous = [
      community('alpha', ['a', 'b', 'c']),
      community('beta', ['d', 'e']),
    ];
    const incoming = [
      { id: 'merged', memberNodeIds: ['a', 'b', 'c', 'd', 'e'] },
    ];
    const result = matchCommunityIdentities(incoming, previous);
    expect(result).toEqual([
      expect.objectContaining({
        incomingId: 'merged',
        stableId: 'alpha',
        kind: 'union',
      }),
    ]);
  });
});
