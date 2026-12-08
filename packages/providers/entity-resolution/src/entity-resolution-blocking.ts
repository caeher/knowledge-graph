import { compareIds } from '@caeher/knowledge-graph-contracts';
import { normalizeCanonicalKey } from '@caeher/knowledge-graph-graph-model';

import type {
  EntityResolutionEntity,
  EntityResolutionMention,
} from './entity-resolution-types.js';

/** Elemento que se agrupa: un nombre distinto o una mención concreta. */
export interface UniqueEntityResolutionEntity extends EntityResolutionEntity {
  readonly normalized: string;
  readonly stableKey: string;
  /** Apariciones de cada forma escrita. */
  readonly surfaceCounts: ReadonlyMap<string, number>;
}

export interface UniqueEntityResolutionMention
  extends UniqueEntityResolutionEntity, EntityResolutionMention {}

export interface CandidatePair<T> {
  readonly left: T;
  readonly right: T;
}

/** La forma más frecuente; los empates no dependen del orden de llegada. */
export function preferredSurface(counts: ReadonlyMap<string, number>): string {
  const [first] = [...counts].sort(
    ([leftSurface, left], [rightSurface, right]) =>
      right - left || compareIds(leftSurface, rightSurface),
  );
  return first?.[0] ?? '';
}

export function dedupeEntities(
  entities: readonly EntityResolutionEntity[],
): readonly UniqueEntityResolutionEntity[] {
  const groups = new Map<
    string,
    {
      readonly type: EntityResolutionEntity['type'];
      readonly normalized: string;
      readonly counts: Map<string, number>;
    }
  >();
  for (const { surface, type } of entities) {
    const normalized = normalizeCanonicalKey(surface);
    const stableKey = `${type}\0${normalized}`;
    const group = groups.get(stableKey) ?? {
      type,
      normalized,
      counts: new Map<string, number>(),
    };
    groups.set(stableKey, group);
    group.counts.set(surface, (group.counts.get(surface) ?? 0) + 1);
  }
  return [...groups]
    .map(([stableKey, { type, normalized, counts }]) => ({
      type,
      normalized,
      stableKey,
      surface: preferredSurface(counts),
      surfaceCounts: counts,
    }))
    .sort((left, right) => compareIds(left.stableKey, right.stableKey));
}

export function uniqueMentionFromInput(
  mention: EntityResolutionMention,
): UniqueEntityResolutionMention {
  return {
    mentionId: mention.mentionId,
    surface: mention.surface,
    type: mention.type,
    context: mention.context,
    normalized: normalizeCanonicalKey(mention.surface),
    stableKey: mention.mentionId,
    surfaceCounts: new Map([[mention.surface, 1]]),
  };
}

/** `mentionId` identifica la mención: las repeticiones se descartan. */
export function dedupeMentions(
  mentions: readonly EntityResolutionMention[],
): readonly UniqueEntityResolutionMention[] {
  const contentKey = (mention: EntityResolutionMention) =>
    JSON.stringify([mention.type, mention.surface, mention.context]);
  const byId = new Map<string, EntityResolutionMention>();
  for (const mention of mentions) {
    const existing = byId.get(mention.mentionId);
    if (existing === undefined || contentKey(mention) < contentKey(existing)) {
      byId.set(mention.mentionId, mention);
    }
  }
  return [...byId.values()]
    .map(uniqueMentionFromInput)
    .sort((left, right) => compareIds(left.stableKey, right.stableKey));
}

export function pairStableKey(pair: CandidatePair<{ stableKey: string }>) {
  return JSON.stringify(
    [pair.left.stableKey, pair.right.stableKey].sort(compareIds),
  );
}

/**
 * Pares del mismo tipo, con igual carácter inicial y longitud parecida, para no comparar
 * todas las entidades entre sí. Espera elementos únicos y ordenados.
 */
export function blockingCandidatePairs<T extends UniqueEntityResolutionEntity>(
  items: readonly T[],
): CandidatePair<T>[] {
  const bucketOf = (item: T) => Math.floor(item.normalized.length / 4);
  const keyOf = (item: T, bucket: number) =>
    `${item.type}\0${item.normalized.slice(0, 1)}\0${String(bucket)}`;
  const buckets = new Map<string, T[]>();
  const pairs: CandidatePair<T>[] = [];
  // Cada elemento se compara con los anteriores de los cubos vecinos: sin duplicados.
  for (const right of items) {
    const bucket = bucketOf(right);
    for (let near = bucket - 2; near <= bucket + 2; near += 1) {
      for (const left of buckets.get(keyOf(right, near)) ?? []) {
        pairs.push({ left, right });
      }
    }
    const key = keyOf(right, bucket);
    const members = buckets.get(key);
    if (members === undefined) {
      buckets.set(key, [right]);
    } else {
      members.push(right);
    }
  }
  return pairs;
}
