import { normalizeCanonicalKey } from '@knowledge-graph/graph-model';

import type { EntityResolutionMention } from './entity-resolution-types.js';
import type { UniqueEntityResolutionEntity } from './entity-resolution-blocking.js';

export interface UniqueEntityResolutionMention extends EntityResolutionMention {
  readonly normalized: string;
  readonly stableKey: string;
}

export function uniqueMentionFromInput(
  mention: EntityResolutionMention,
): UniqueEntityResolutionMention {
  const normalized = normalizeCanonicalKey(mention.surface);
  return {
    ...mention,
    normalized,
    stableKey: `${mention.type}\0${mention.mentionId}`,
  };
}

export function dedupeMentions(
  mentions: readonly EntityResolutionMention[],
): readonly UniqueEntityResolutionMention[] {
  const seen = new Map<string, UniqueEntityResolutionMention>();
  for (const mention of mentions) {
    const unique = uniqueMentionFromInput(mention);
    if (!seen.has(unique.stableKey)) {
      seen.set(unique.stableKey, unique);
    }
  }
  return [...seen.values()].sort((left, right) =>
    left.stableKey.localeCompare(right.stableKey),
  );
}

function adjacentBlockingBuckets(
  entity: Pick<UniqueEntityResolutionEntity, 'type' | 'normalized'>,
): readonly string[] {
  const first = entity.normalized.length > 0 ? entity.normalized[0] : '#';
  const lengthBucket = Math.floor(entity.normalized.length / 4);
  const keys = new Set<string>();
  keys.add(`${entity.type}\0${first}\0${lengthBucket}`);
  keys.add(`${entity.type}\0${first}\0${lengthBucket - 1}`);
  keys.add(`${entity.type}\0${first}\0${lengthBucket + 1}`);
  return [...keys];
}

export function mentionPairStableKey(
  left: UniqueEntityResolutionMention,
  right: UniqueEntityResolutionMention,
): string {
  return left.stableKey < right.stableKey
    ? `${left.stableKey}\0${right.stableKey}`
    : `${right.stableKey}\0${left.stableKey}`;
}

export function generateMentionBlockingCandidatePairs(
  mentions: readonly EntityResolutionMention[],
): readonly {
  readonly left: EntityResolutionMention;
  readonly right: EntityResolutionMention;
}[] {
  const unique = dedupeMentions(mentions);
  const bucketLists = new Map<string, UniqueEntityResolutionMention[]>();

  for (const mention of unique) {
    for (const bucketKey of adjacentBlockingBuckets(mention)) {
      const list = bucketLists.get(bucketKey);
      if (list === undefined) {
        bucketLists.set(bucketKey, [mention]);
      } else if (!list.some((item) => item.stableKey === mention.stableKey)) {
        list.push(mention);
      }
    }
  }

  const pairs = new Map<
    string,
    {
      readonly left: EntityResolutionMention;
      readonly right: EntityResolutionMention;
    }
  >();

  for (const group of bucketLists.values()) {
    const sortedGroup = [...group].sort((left, right) =>
      left.stableKey.localeCompare(right.stableKey),
    );
    for (let leftIndex = 0; leftIndex < sortedGroup.length; leftIndex += 1) {
      const left = sortedGroup[leftIndex];
      if (left === undefined) {
        continue;
      }
      for (
        let rightIndex = leftIndex + 1;
        rightIndex < sortedGroup.length;
        rightIndex += 1
      ) {
        const right = sortedGroup[rightIndex];
        if (right === undefined) {
          continue;
        }
        if (left.type !== right.type) {
          continue;
        }
        const key = mentionPairStableKey(left, right);
        if (!pairs.has(key)) {
          pairs.set(key, {
            left: {
              mentionId: left.mentionId,
              surface: left.surface,
              type: left.type,
              context: left.context,
            },
            right: {
              mentionId: right.mentionId,
              surface: right.surface,
              type: right.type,
              context: right.context,
            },
          });
        }
      }
    }
  }

  return [...pairs.values()].sort((left, right) => {
    const leftKey = mentionPairStableKey(
      uniqueMentionFromInput(left.left),
      uniqueMentionFromInput(left.right),
    );
    const rightKey = mentionPairStableKey(
      uniqueMentionFromInput(right.left),
      uniqueMentionFromInput(right.right),
    );
    return leftKey.localeCompare(rightKey);
  });
}
