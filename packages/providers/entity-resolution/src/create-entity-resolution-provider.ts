import { EntityAliasRegistry } from './entity-alias-registry.js';
import {
  blockingCandidatePairs,
  dedupeEntities,
} from './entity-resolution-blocking.js';
import type { EntityResolutionProvider } from './entity-resolution-provider.js';
import {
  EntityResolutionThresholdResolver,
  type EntityResolutionThresholdResolverOptions,
} from './entity-resolution-thresholds.js';
import {
  ENTITY_RESOLUTION_SCORE_RANGE,
  type EntityResolutionDecision,
  type EntityResolutionDictionaryEntry,
  type EntityResolutionScoredPair,
} from './entity-resolution-types.js';
import {
  buildClusters,
  clusterItems,
  pendingReviews,
} from './resolve-entity-clusters.js';
import {
  buildNeverMergeKey,
  scoreEntityResolutionPair,
  type EntityResolutionScoringOptions,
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

export function resolveScoringOptions(
  options: CreateEntityResolutionProviderOptions,
): EntityResolutionScoringOptions {
  return {
    registry: EntityAliasRegistry.fromDictionary(options.dictionary ?? []),
    neverMerge: new Set(
      (options.neverMergePairs ?? []).map((pair) =>
        buildNeverMergeKey(pair.left, pair.right),
      ),
    ),
    shortAcronymMaxLength: options.shortAcronymMaxLength ?? 3,
    characterNgramSize: options.characterNgramSize ?? 2,
  };
}

export function createEntityResolutionProvider(
  options: CreateEntityResolutionProviderOptions = {},
): EntityResolutionProvider {
  const scoring = resolveScoringOptions(options);
  const thresholdResolver = new EntityResolutionThresholdResolver(
    options.thresholds,
  );

  function decide(
    scored: EntityResolutionScoredPair,
  ): EntityResolutionDecision {
    if (scored.neverMerge || scored.homonymBlocked) {
      return 'separate';
    }
    if (scored.aliasMatch) {
      return 'merge';
    }
    if (scored.exactMatch) {
      return scored.semanticReview ? 'review' : 'merge';
    }
    const thresholds = thresholdResolver.thresholdsFor(scored.left.type);
    if (!scored.fuzzyBlocked && !scored.semanticAloneBlocked) {
      // Los nombres deben parecerse por sí mismos para fusionar sin revisión.
      if (
        scored.score >= thresholds.merge &&
        scored.fuzzyScore >= thresholds.review
      ) {
        return 'merge';
      }
      if (scored.score >= thresholds.review) {
        return 'review';
      }
    }
    return scored.semanticReview ? 'review' : 'separate';
  }

  return {
    name: options.name ?? 'entity-resolution',
    version: options.version ?? '1.0.0',
    kind: 'entity-resolution',
    execution: 'local',
    capabilities: [],
    scoreRange: ENTITY_RESOLUTION_SCORE_RANGE,
    decide,

    generateCandidatePairs: (entities) =>
      blockingCandidatePairs(dedupeEntities(entities)).map(
        ({ left, right }) => ({
          left: { surface: left.surface, type: left.type },
          right: { surface: right.surface, type: right.type },
        }),
      ),

    scorePair: (left, right) =>
      scoreEntityResolutionPair(
        dedupeEntities([left])[0]!,
        dedupeEntities([right])[0]!,
        scoring,
      ),

    resolve(entities) {
      const items = dedupeEntities(entities);
      const pairs = blockingCandidatePairs(items).map((pair) => {
        const scored = scoreEntityResolutionPair(
          pair.left,
          pair.right,
          scoring,
        );
        return { ...pair, scored, decision: decide(scored) };
      });
      const clusters = clusterItems(items, pairs, scoring);
      return {
        clusters: buildClusters(items, clusters, scoring.registry),
        pendingReview: pendingReviews(clusters, pairs).map(
          ({ scored, decision }) => ({ scored, decision }),
        ),
      };
    },
  };
}
