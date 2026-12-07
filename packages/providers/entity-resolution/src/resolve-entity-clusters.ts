import type { EntityExtractionType } from '@knowledge-graph/contracts';

import { DeterministicUnionFind } from './deterministic-union-find.js';
import type { EntityAliasRegistry } from './entity-alias-registry.js';
import {
  dedupeEntities,
  type UniqueEntityResolutionEntity,
} from './entity-resolution-blocking.js';
import type {
  EntityResolutionCluster,
  EntityResolutionEntity,
  EntityResolutionPairDecision,
  EntityResolutionResult,
  EntityResolutionScoredPair,
} from './entity-resolution-types.js';
import type { EntityResolutionThresholdResolver } from './entity-resolution-thresholds.js';
import { uniqueEntityFromSurface } from './score-entity-resolution-pair.js';
import type { FuzzyMergeGuardOptions } from './fuzzy-merge-guards.js';
import type { EntityResolutionDecision } from './entity-resolution-types.js';

export interface ResolveEntityClustersOptions {
  readonly registry: EntityAliasRegistry;
  readonly neverMerge: ReadonlySet<string>;
  readonly fuzzyGuard: FuzzyMergeGuardOptions;
  readonly characterNgramSize: number;
  readonly thresholdResolver: EntityResolutionThresholdResolver;
  readonly generateCandidatePairs: (
    entities: readonly EntityResolutionEntity[],
  ) => readonly {
    readonly left: EntityResolutionEntity;
    readonly right: EntityResolutionEntity;
  }[];
  readonly scorePair: (
    left: EntityResolutionEntity,
    right: EntityResolutionEntity,
  ) => EntityResolutionScoredPair;
  readonly decide: (
    scored: EntityResolutionScoredPair,
  ) => EntityResolutionDecision;
}

export function pickClusterCanonical(input: {
  readonly type: EntityExtractionType;
  readonly members: readonly {
    readonly surface: string;
    readonly stableKey?: string | undefined;
  }[];
  readonly registry: EntityAliasRegistry;
}): string {
  for (const member of input.members) {
    const declared = input.registry.lookupCanonical(input.type, member.surface);
    if (declared !== undefined) {
      return declared;
    }
  }
  const sorted = [...input.members].sort((left, right) => {
    const leftKey = left.stableKey ?? left.surface;
    const rightKey = right.stableKey ?? right.surface;
    return leftKey.localeCompare(rightKey);
  });
  return sorted[0]?.surface ?? '';
}

function buildClusters(
  entities: readonly UniqueEntityResolutionEntity[],
  union: DeterministicUnionFind,
  registry: EntityAliasRegistry,
): readonly EntityResolutionCluster[] {
  const byRoot = union.clusters();
  const clusters: EntityResolutionCluster[] = [];
  const entityByKey = new Map(
    entities.map((entity) => [entity.stableKey, entity] as const),
  );

  for (const [, memberKeys] of [...byRoot.entries()].sort((left, right) =>
    left[0].localeCompare(right[0]),
  )) {
    const members = memberKeys
      .map((key) => entityByKey.get(key))
      .filter(
        (value): value is UniqueEntityResolutionEntity => value !== undefined,
      );
    if (members.length === 0) {
      continue;
    }
    const type = members[0]?.type ?? 'concept';
    const canonical = pickClusterCanonical({ type, members, registry });
    const surfaces = [...members]
      .map((member) => member.surface)
      .sort((left, right) => left.localeCompare(right));
    const aliasSet = new Set(registry.aliasesForCanonical(type, canonical));
    for (const surface of surfaces) {
      aliasSet.add(surface);
    }
    const aliases = [...aliasSet].sort((left, right) =>
      left.localeCompare(right),
    );
    clusters.push({
      canonical,
      type,
      surfaces,
      aliases,
    });
  }

  return clusters;
}

export function resolveEntityClusters(
  entities: readonly EntityResolutionEntity[],
  options: ResolveEntityClustersOptions,
): EntityResolutionResult {
  const unique = dedupeEntities(entities);
  const union = new DeterministicUnionFind(
    unique.map((entity) => entity.stableKey),
  );

  for (const entity of unique) {
    const declared = options.registry.lookupCanonical(
      entity.type,
      entity.surface,
    );
    if (declared === undefined) {
      continue;
    }
    const anchor = uniqueEntityFromSurface({
      surface: declared,
      type: entity.type,
    });
    if (anchor.stableKey !== entity.stableKey) {
      union.union(entity.stableKey, anchor.stableKey);
    }
  }

  const pendingReview: EntityResolutionPairDecision[] = [];
  const pairs = options.generateCandidatePairs(entities);

  for (const pair of pairs) {
    const scored = options.scorePair(pair.left, pair.right);
    const decision = options.decide(scored);

    if (decision === 'merge') {
      const leftUnique = uniqueEntityFromSurface(pair.left);
      const rightUnique = uniqueEntityFromSurface(pair.right);
      union.union(leftUnique.stableKey, rightUnique.stableKey);
      continue;
    }
    if (decision === 'review') {
      pendingReview.push({ scored, decision });
    }
  }

  pendingReview.sort((left, right) => {
    const leftKey = `${left.scored.left.type}\0${left.scored.left.surface}\0${left.scored.right.surface}`;
    const rightKey = `${right.scored.left.type}\0${right.scored.left.surface}\0${right.scored.right.surface}`;
    return leftKey.localeCompare(rightKey);
  });

  return {
    clusters: buildClusters(unique, union, options.registry),
    pendingReview,
  };
}
