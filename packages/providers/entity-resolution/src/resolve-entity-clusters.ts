import { compareIds } from '@caeher/knowledge-graph-contracts';

import { ConstrainedClusters } from './constrained-clusters.js';
import type { EntityAliasRegistry } from './entity-alias-registry.js';
import {
  pairStableKey,
  preferredSurface,
  type CandidatePair,
  type UniqueEntityResolutionEntity,
} from './entity-resolution-blocking.js';
import type {
  EntityResolutionCluster,
  EntityResolutionDecision,
  EntityResolutionScoredPair,
} from './entity-resolution-types.js';
import { buildNeverMergeKey } from './score-entity-resolution-pair.js';

export interface DecidedPair<
  T extends UniqueEntityResolutionEntity,
> extends CandidatePair<T> {
  readonly scored: EntityResolutionScoredPair;
  readonly decision: EntityResolutionDecision;
}

/** Mejor puntuación primero; los empates no dependen del orden de llegada. */
function sortPairs<T extends UniqueEntityResolutionEntity>(
  pairs: readonly DecidedPair<T>[],
): DecidedPair<T>[] {
  return pairs
    .map((pair) => ({ pair, key: pairStableKey(pair) }))
    .sort(
      (left, right) =>
        right.pair.scored.score - left.pair.scored.score ||
        compareIds(left.key, right.key),
    )
    .map(({ pair }) => pair);
}

/** Agrupa los elementos respetando los pares que no deben fusionarse. */
export function clusterItems<T extends UniqueEntityResolutionEntity>(
  items: readonly T[],
  pairs: readonly DecidedPair<T>[],
  options: {
    readonly registry: EntityAliasRegistry;
    readonly neverMerge: ReadonlySet<string>;
  },
): ConstrainedClusters {
  const clusters = new ConstrainedClusters(items.map((item) => item.stableKey));

  const byName = new Map<string, T[]>();
  const byCanonical = new Map<string, T[]>();
  const add = (groups: Map<string, T[]>, key: string, item: T) => {
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [item]);
    } else {
      group.push(item);
    }
  };
  for (const item of items) {
    add(byName, item.normalized, item);
    const canonical = options.registry.lookupCanonical(item.type, item.surface);
    if (canonical !== undefined) {
      add(byCanonical, buildNeverMergeKey(item.type, canonical), item);
    }
  }

  for (const key of options.neverMerge) {
    const [leftName = '', rightName = ''] = key.split('\0');
    if (leftName !== rightName) {
      for (const left of byName.get(leftName) ?? []) {
        for (const right of byName.get(rightName) ?? []) {
          clusters.separate(left.stableKey, right.stableKey);
        }
      }
    }
  }
  // Basta un representante: los demás se unen a él por sus alias.
  const declared = [...byCanonical.values()];
  for (const [index, left] of declared.entries()) {
    for (const right of declared.slice(index + 1)) {
      if (left[0]!.type === right[0]!.type) {
        clusters.separate(left[0]!.stableKey, right[0]!.stableKey);
      }
    }
  }
  for (const { left, right, scored } of pairs) {
    if (scored.homonymBlocked || scored.neverMerge) {
      clusters.separate(left.stableKey, right.stableKey);
    }
  }

  for (const [first, ...rest] of declared) {
    for (const item of rest) {
      clusters.join(first!.stableKey, item.stableKey);
    }
  }
  for (const pair of sortPairs(pairs)) {
    if (pair.decision === 'merge') {
      clusters.join(pair.left.stableKey, pair.right.stableKey);
    }
  }
  return clusters;
}

/** El par más dudoso entre cada dos grupos que aún podrían unirse. */
export function pendingReviews<T extends UniqueEntityResolutionEntity>(
  clusters: ConstrainedClusters,
  pairs: readonly DecidedPair<T>[],
): DecidedPair<T>[] {
  const seen = new Set<string>();
  return sortPairs(pairs.filter((pair) => pair.decision === 'review')).filter(
    ({ left, right }) => {
      const roots = [left, right].map((item) => clusters.find(item.stableKey));
      const key = JSON.stringify(roots.sort(compareIds));
      if (
        roots[0] === roots[1] ||
        seen.has(key) ||
        !clusters.canJoin(left.stableKey, right.stableKey)
      ) {
        return false;
      }
      seen.add(key);
      return true;
    },
  );
}

export function buildClusters<
  T extends UniqueEntityResolutionEntity & {
    readonly mentionId?: string | undefined;
  },
>(
  items: readonly T[],
  clusters: ConstrainedClusters,
  registry: EntityAliasRegistry,
): EntityResolutionCluster[] {
  const byKey = new Map(items.map((item) => [item.stableKey, item]));
  return clusters
    .groups()
    .map((group) => [...group].sort(compareIds))
    .sort((left, right) => compareIds(left[0]!, right[0]!))
    .map((keys) => {
      const members = keys.map((key) => byKey.get(key)!);
      const { type } = members[0]!;
      const counts = new Map<string, number>();
      for (const member of members) {
        for (const [surface, count] of member.surfaceCounts) {
          counts.set(surface, (counts.get(surface) ?? 0) + count);
        }
      }
      const canonical =
        members
          .map((member) => registry.lookupCanonical(type, member.surface))
          .find((value) => value !== undefined) ?? preferredSurface(counts);
      const surfaces = [...counts.keys()].sort(compareIds);
      const mentionIds = members.flatMap((member) => member.mentionId ?? []);
      return {
        canonical,
        type,
        surfaces,
        aliases: [
          ...new Set([
            ...registry.aliasesForCanonical(type, canonical),
            ...surfaces,
          ]),
        ].sort(compareIds),
        ...(mentionIds.length === 0 ? {} : { mentionIds }),
      };
    });
}
