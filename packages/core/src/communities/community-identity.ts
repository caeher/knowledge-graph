import type { Community } from '@caeher/knowledge-graph-graph-model';

export const COMMUNITY_MATCH_THRESHOLD = 0.5;

export type CommunityIdentityKind = 'match' | 'split' | 'union' | 'new';

export interface IncomingCommunity {
  readonly id: string;
  readonly memberNodeIds: readonly string[];
  /** Nivel jerárquico; solo se emparejan comunidades del mismo. */
  readonly level?: number | undefined;
}

export interface CommunityIdentityAssignment {
  readonly incomingId: string;
  readonly stableId: string;
  readonly previous: Community | undefined;
  readonly kind: CommunityIdentityKind;
}

function levelOf(community: Community): number {
  const level = community.properties['level'];
  return typeof level === 'number' ? level : 0;
}

function memberSet(ids: readonly string[]): Set<string> {
  return new Set(ids);
}

function intersectionSize(left: Set<string>, right: Set<string>): number {
  let count = 0;
  for (const id of left) {
    if (right.has(id)) {
      count += 1;
    }
  }
  return count;
}

function jaccard(left: Set<string>, right: Set<string>): number {
  const overlap = intersectionSize(left, right);
  const union = left.size + right.size - overlap;
  return union === 0 ? 0 : overlap / union;
}

interface PairScore {
  readonly previousIndex: number;
  readonly incomingIndex: number;
  readonly jaccard: number;
  readonly intersection: number;
}

/**
 * Empareja comunidades nuevas con las previas por solapamiento de miembros.
 *
 * - **match:** Jaccard ≥ umbral y asignación 1-1.
 * - **split:** una comunidad previa se reparte; la de mayor Jaccard hereda el id
 *   y las demás reciben un id nuevo.
 * - **union:** varias previas caen en una nueva; sobrevive el id de mayor Jaccard
 *   (empate: más intersección, luego id lexicográfico menor).
 */
export function matchCommunityIdentities(
  incoming: readonly IncomingCommunity[],
  previous: readonly Community[],
  threshold = COMMUNITY_MATCH_THRESHOLD,
): readonly CommunityIdentityAssignment[] {
  const incomingSets = incoming.map((item) => memberSet(item.memberNodeIds));
  const previousSets = previous.map((item) => memberSet(item.memberNodeIds));
  const pairs: PairScore[] = [];
  for (const [previousIndex, previousMembers] of previousSets.entries()) {
    for (const [incomingIndex, incomingMembers] of incomingSets.entries()) {
      if (
        levelOf(previous[previousIndex]!) !==
        (incoming[incomingIndex]!.level ?? 0)
      ) {
        continue;
      }
      const overlap = intersectionSize(previousMembers, incomingMembers);
      if (overlap === 0) {
        continue;
      }
      pairs.push({
        previousIndex,
        incomingIndex,
        jaccard: jaccard(previousMembers, incomingMembers),
        intersection: overlap,
      });
    }
  }
  pairs.sort((left, right) => {
    if (right.jaccard !== left.jaccard) {
      return right.jaccard - left.jaccard;
    }
    if (right.intersection !== left.intersection) {
      return right.intersection - left.intersection;
    }
    const previousDelta = (
      previous[left.previousIndex]?.id ?? ''
    ).localeCompare(previous[right.previousIndex]?.id ?? '');
    if (previousDelta !== 0) {
      return previousDelta;
    }
    return (incoming[left.incomingIndex]?.id ?? '').localeCompare(
      incoming[right.incomingIndex]?.id ?? '',
    );
  });

  const usedPrevious = new Set<number>();
  const usedIncoming = new Set<number>();
  const assigned = new Map<number, number>();
  for (const pair of pairs) {
    if (pair.jaccard < threshold) {
      continue;
    }
    if (
      usedPrevious.has(pair.previousIndex) ||
      usedIncoming.has(pair.incomingIndex)
    ) {
      continue;
    }
    usedPrevious.add(pair.previousIndex);
    usedIncoming.add(pair.incomingIndex);
    assigned.set(pair.incomingIndex, pair.previousIndex);
  }

  // El id de una comunidad nueva deriva de sus miembros y puede coincidir con el
  // que ya conserva otra cuyos miembros cambiaron.
  const takenIds = new Set(previous.map((item) => item.id));
  const freshId = (id: string): string => {
    let candidate = id;
    for (let suffix = 2; takenIds.has(candidate); suffix += 1) {
      candidate = `${id}~${String(suffix)}`;
    }
    takenIds.add(candidate);
    return candidate;
  };
  const overlapsOther = (incomingIndex: number, except?: number) =>
    previousSets.some(
      (members, index) =>
        index !== except &&
        levelOf(previous[index]!) === (incoming[incomingIndex]!.level ?? 0) &&
        intersectionSize(members, incomingSets[incomingIndex]!) > 0,
    );

  return incoming.map((item, incomingIndex) => {
    const previousIndex = assigned.get(incomingIndex);
    if (previousIndex !== undefined) {
      const matched = previous[previousIndex]!;
      return {
        incomingId: item.id,
        stableId: matched.id,
        previous: matched,
        kind: overlapsOther(incomingIndex, previousIndex) ? 'union' : 'match',
      };
    }
    return {
      incomingId: item.id,
      stableId: freshId(item.id),
      previous: undefined,
      kind: overlapsOther(incomingIndex) ? 'split' : 'new',
    };
  });
}

export function isManualCommunityName(community: Community): boolean {
  return (
    community.metadata['namingOrigin'] === 'manual' ||
    community.properties['namingOrigin'] === 'manual'
  );
}

export function membersEqual(
  left: readonly string[],
  right: readonly string[],
): boolean {
  if (left.length !== right.length) {
    return false;
  }
  const other = new Set(right);
  return left.every((id) => other.has(id));
}
