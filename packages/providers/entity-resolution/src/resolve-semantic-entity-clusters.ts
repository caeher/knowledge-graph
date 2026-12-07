import type { EntityAliasRegistry } from './entity-alias-registry.js';
import { DeterministicUnionFind } from './deterministic-union-find.js';
import {
  dedupeMentions,
  uniqueMentionFromInput,
  type UniqueEntityResolutionMention,
} from './entity-resolution-mention-blocking.js';
import type {
  EntityResolutionCluster,
  EntityResolutionMention,
  EntityResolutionPairDecision,
  EntityResolutionResult,
  EntityResolutionScoredPair,
} from './entity-resolution-types.js';
import type { EntityResolutionDecision } from './entity-resolution-types.js';
import { pickClusterCanonical } from './resolve-entity-clusters.js';

export interface ResolveSemanticEntityClustersOptions {
  readonly registry: EntityAliasRegistry;
  readonly pairs: readonly {
    readonly left: EntityResolutionMention;
    readonly right: EntityResolutionMention;
  }[];
  readonly scorePair: (
    left: UniqueEntityResolutionMention,
    right: UniqueEntityResolutionMention,
  ) => EntityResolutionScoredPair;
  readonly decide: (
    scored: EntityResolutionScoredPair,
  ) => EntityResolutionDecision;
}

function buildMentionClusters(
  mentions: readonly UniqueEntityResolutionMention[],
  union: DeterministicUnionFind,
  registry: EntityAliasRegistry,
): readonly EntityResolutionCluster[] {
  const byRoot = union.clusters();
  const clusters: EntityResolutionCluster[] = [];
  const mentionByKey = new Map(
    mentions.map((mention) => [mention.stableKey, mention] as const),
  );

  for (const [, memberKeys] of [...byRoot.entries()].sort((left, right) =>
    left[0].localeCompare(right[0]),
  )) {
    const members = memberKeys
      .map((key) => mentionByKey.get(key))
      .filter(
        (value): value is UniqueEntityResolutionMention => value !== undefined,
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

export function resolveSemanticEntityClusters(
  mentions: readonly EntityResolutionMention[],
  options: ResolveSemanticEntityClustersOptions,
): EntityResolutionResult {
  const unique = dedupeMentions(mentions);
  const union = new DeterministicUnionFind(
    unique.map((mention) => mention.stableKey),
  );

  for (const mention of unique) {
    const declared = options.registry.lookupCanonical(
      mention.type,
      mention.surface,
    );
    if (declared === undefined) {
      continue;
    }
    const anchor = uniqueMentionFromInput({
      mentionId: `${mention.type}\0declared\0${declared}`,
      surface: declared,
      type: mention.type,
      context: '',
    });
    if (anchor.stableKey !== mention.stableKey) {
      union.union(mention.stableKey, anchor.stableKey);
    }
  }

  const pendingReview: EntityResolutionPairDecision[] = [];

  for (const pair of options.pairs) {
    const left = uniqueMentionFromInput(pair.left);
    const right = uniqueMentionFromInput(pair.right);
    const scored = options.scorePair(left, right);
    const decision = options.decide(scored);

    if (decision === 'merge') {
      union.union(left.stableKey, right.stableKey);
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
    clusters: buildMentionClusters(unique, union, options.registry),
    pendingReview,
  };
}
