import type { EntityExtractionType } from '@knowledge-graph/contracts';
import { normalizeCanonicalKey } from '@knowledge-graph/graph-model';

import type { EntityResolutionEntity } from './entity-resolution-types.js';

export interface UniqueEntityResolutionEntity extends EntityResolutionEntity {
  readonly normalized: string;
  readonly stableKey: string;
}

export function dedupeEntities(
  entities: readonly EntityResolutionEntity[],
): readonly UniqueEntityResolutionEntity[] {
  const seen = new Map<string, UniqueEntityResolutionEntity>();
  for (const entity of entities) {
    const normalized = normalizeCanonicalKey(entity.surface);
    const stableKey = `${entity.type}\0${normalized}`;
    if (!seen.has(stableKey)) {
      seen.set(stableKey, { ...entity, normalized, stableKey });
    }
  }
  return [...seen.values()].sort((left, right) =>
    left.stableKey.localeCompare(right.stableKey),
  );
}

/**
 * Agrupa entidades para limitar comparaciones: mismo tipo, primer carácter y cubo de longitud.
 */
export function blockingBucketKey(
  entity: UniqueEntityResolutionEntity,
): string {
  const first = entity.normalized.length > 0 ? entity.normalized[0] : '#';
  const lengthBucket = Math.floor(entity.normalized.length / 4);
  return `${entity.type}\0${first}\0${lengthBucket}`;
}

export function groupEntitiesByBlockingBucket(
  entities: readonly UniqueEntityResolutionEntity[],
): ReadonlyMap<string, readonly UniqueEntityResolutionEntity[]> {
  const buckets = new Map<string, UniqueEntityResolutionEntity[]>();
  for (const entity of entities) {
    const key = blockingBucketKey(entity);
    const list = buckets.get(key);
    if (list === undefined) {
      buckets.set(key, [entity]);
    } else {
      list.push(entity);
    }
  }
  for (const list of buckets.values()) {
    list.sort((left, right) => left.stableKey.localeCompare(right.stableKey));
  }
  return buckets;
}

export function pairStableKey(
  left: UniqueEntityResolutionEntity,
  right: UniqueEntityResolutionEntity,
): string {
  return left.stableKey < right.stableKey
    ? `${left.stableKey}\0${right.stableKey}`
    : `${right.stableKey}\0${left.stableKey}`;
}

export function typesCompatible(
  left: EntityExtractionType,
  right: EntityExtractionType,
): boolean {
  return left === right;
}
