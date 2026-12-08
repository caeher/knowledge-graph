import {
  normalizeCommunityInput,
  type Community,
} from '@caeher/knowledge-graph-graph-model';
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

  it('does not match communities of different levels', () => {
    const previous = [
      normalizeCommunityInput({
        id: 'fine',
        label: 'Fine',
        memberNodeIds: ['a', 'b'],
        properties: { level: 0 },
      }),
    ];
    const [assignment] = matchCommunityIdentities(
      [{ id: 'coarse', memberNodeIds: ['a', 'b'], level: 1 }],
      previous,
    );
    expect(assignment).toMatchObject({ stableId: 'coarse', kind: 'new' });
  });

  it('never gives a new community an id that another one keeps', () => {
    const previous = [
      normalizeCommunityInput({
        id: 'x',
        label: 'X',
        memberNodeIds: ['a', 'b', 'c', 'd'],
      }),
    ];
    const ids = matchCommunityIdentities(
      [
        { id: 'y', memberNodeIds: ['a', 'b', 'c'] },
        { id: 'x', memberNodeIds: ['d'] },
      ],
      previous,
    ).map((item) => item.stableId);
    expect(ids).toEqual(['x', 'x~2']);
  });
});
