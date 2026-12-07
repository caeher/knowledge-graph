import { EntityAliasRegistry } from './entity-alias-registry.js';
import {
  dedupeEntities,
  pairStableKey,
  type UniqueEntityResolutionEntity,
} from './entity-resolution-blocking.js';
import type { EntityResolutionProvider } from './entity-resolution-provider.js';
import {
  ENTITY_RESOLUTION_SCORE_RANGE,
  type EntityResolutionDecision,
  type EntityResolutionDictionaryEntry,
  type EntityResolutionEntity,
  type EntityResolutionPairRef,
  type EntityResolutionResult,
  type EntityResolutionScoredPair,
} from './entity-resolution-types.js';
import {
  EntityResolutionThresholdResolver,
  type EntityResolutionThresholdResolverOptions,
} from './entity-resolution-thresholds.js';
import {
  buildNeverMergeKey,
  type FuzzyMergeGuardOptions,
} from './fuzzy-merge-guards.js';
import { resolveEntityClusters } from './resolve-entity-clusters.js';
import {
  scoreEntityResolutionPair,
  uniqueEntityFromSurface,
} from './score-entity-resolution-pair.js';

export interface CreateEntityResolutionProviderOptions {
  readonly name?: string | undefined;
  readonly version?: string | undefined;
  readonly dictionary?: readonly EntityResolutionDictionaryEntry[] | undefined;
  readonly neverMergePairs?:
    | readonly {
        readonly left: string;
        readonly right: string;
      }[]
    | undefined;
  readonly shortAcronymMaxLength?: number | undefined;
  readonly characterNgramSize?: number | undefined;
  readonly thresholds?: EntityResolutionThresholdResolverOptions | undefined;
}

function adjacentBlockingBuckets(
  entity: UniqueEntityResolutionEntity,
): readonly string[] {
  const first = entity.normalized.length > 0 ? entity.normalized[0] : '#';
  const lengthBucket = Math.floor(entity.normalized.length / 4);
  const keys = new Set<string>();
  keys.add(`${entity.type}\0${first}\0${lengthBucket}`);
  keys.add(`${entity.type}\0${first}\0${lengthBucket - 1}`);
  keys.add(`${entity.type}\0${first}\0${lengthBucket + 1}`);
  return [...keys];
}

export function createEntityResolutionProvider(
  options: CreateEntityResolutionProviderOptions = {},
): EntityResolutionProvider {
  const name = options.name ?? 'entity-resolution';
  const version = options.version ?? '1.0.0';
  const registry = EntityAliasRegistry.fromDictionary(options.dictionary ?? []);
  const neverMerge = new Set<string>();
  for (const pair of options.neverMergePairs ?? []) {
    neverMerge.add(buildNeverMergeKey(pair.left, pair.right));
  }
  const fuzzyGuard: FuzzyMergeGuardOptions = {
    shortAcronymMaxLength: options.shortAcronymMaxLength ?? 3,
  };
  const characterNgramSize = options.characterNgramSize ?? 2;
  const thresholdResolver = new EntityResolutionThresholdResolver(
    options.thresholds,
  );

  const scoreContext = {
    registry,
    neverMerge,
    fuzzyGuard,
    characterNgramSize,
  };

  function decide(
    scored: EntityResolutionScoredPair,
  ): EntityResolutionDecision {
    if (scored.aliasMatch || scored.exactMatch) {
      return 'merge';
    }
    const thresholds = thresholdResolver.thresholdsFor(scored.left.type);
    if (scored.fuzzyBlocked || scored.homonymBlocked) {
      return 'separate';
    }
    if (scored.score >= thresholds.merge) {
      return 'merge';
    }
    if (scored.score >= thresholds.review) {
      return 'review';
    }
    return 'separate';
  }

  function scorePair(
    left: EntityResolutionEntity,
    right: EntityResolutionEntity,
  ): EntityResolutionScoredPair {
    return scoreEntityResolutionPair({
      left: uniqueEntityFromSurface(left),
      right: uniqueEntityFromSurface(right),
      ...scoreContext,
    });
  }

  function generateCandidatePairs(
    entities: readonly EntityResolutionEntity[],
  ): readonly EntityResolutionPairRef[] {
    const unique = dedupeEntities(entities);
    const bucketLists = new Map<string, UniqueEntityResolutionEntity[]>();

    for (const entity of unique) {
      for (const bucketKey of adjacentBlockingBuckets(entity)) {
        const list = bucketLists.get(bucketKey);
        if (list === undefined) {
          bucketLists.set(bucketKey, [entity]);
        } else if (!list.some((item) => item.stableKey === entity.stableKey)) {
          list.push(entity);
        }
      }
    }

    const pairs = new Map<string, EntityResolutionPairRef>();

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
          const key = pairStableKey(left, right);
          if (!pairs.has(key)) {
            pairs.set(key, {
              left: { surface: left.surface, type: left.type },
              right: { surface: right.surface, type: right.type },
            });
          }
        }
      }
    }

    return [...pairs.values()].sort((left, right) => {
      const leftKey = pairStableKey(
        uniqueEntityFromSurface(left.left),
        uniqueEntityFromSurface(left.right),
      );
      const rightKey = pairStableKey(
        uniqueEntityFromSurface(right.left),
        uniqueEntityFromSurface(right.right),
      );
      return leftKey.localeCompare(rightKey);
    });
  }

  return {
    name,
    version,
    kind: 'entity-resolution',
    execution: 'local',
    capabilities: [],
    scoreRange: ENTITY_RESOLUTION_SCORE_RANGE,

    generateCandidatePairs,
    scorePair,
    decide,

    resolve(
      entities: readonly EntityResolutionEntity[],
    ): EntityResolutionResult {
      return resolveEntityClusters(entities, {
        registry,
        neverMerge,
        fuzzyGuard,
        characterNgramSize,
        thresholdResolver,
        generateCandidatePairs,
        scorePair,
        decide,
      });
    },
  };
}
