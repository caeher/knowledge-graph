import type { EntityExtractionType } from '@knowledge-graph/contracts';

import type { EntityAliasRegistry } from './entity-alias-registry.js';

export interface FuzzyMergeGuardOptions {
  readonly shortAcronymMaxLength: number;
}

function orderedNormalizedPair(
  left: string,
  right: string,
): readonly [string, string] {
  return left <= right ? [left, right] : [right, left];
}

export function buildNeverMergeKey(left: string, right: string): string {
  const [a, b] = orderedNormalizedPair(left, right);
  return `${a}\0${b}`;
}

/**
 * Determina si la fusión solo por similitud difusa debe estar bloqueada.
 * Las coincidencias exactas y de alias quedan fuera de este guardia.
 */
export function isFuzzyMergeBlocked(input: {
  readonly type: EntityExtractionType;
  readonly leftSurface: string;
  readonly rightSurface: string;
  readonly normalizedLeft: string;
  readonly normalizedRight: string;
  readonly registry: EntityAliasRegistry;
  readonly neverMerge: ReadonlySet<string>;
  readonly options: FuzzyMergeGuardOptions;
}): boolean {
  if (input.normalizedLeft === input.normalizedRight) {
    return false;
  }
  if (
    input.registry.sameCanonical(
      input.type,
      input.leftSurface,
      input.rightSurface,
    )
  ) {
    return false;
  }
  const neverKey = buildNeverMergeKey(
    input.normalizedLeft,
    input.normalizedRight,
  );
  if (input.neverMerge.has(neverKey)) {
    return true;
  }

  const shorterLen = Math.min(
    input.normalizedLeft.length,
    input.normalizedRight.length,
  );
  if (shorterLen <= input.options.shortAcronymMaxLength) {
    return true;
  }

  const shorter =
    input.normalizedLeft.length <= input.normalizedRight.length
      ? input.normalizedLeft
      : input.normalizedRight;
  const longer =
    input.normalizedLeft.length <= input.normalizedRight.length
      ? input.normalizedRight
      : input.normalizedLeft;
  if (longer.startsWith(shorter) && shorter.length < longer.length) {
    return true;
  }

  return false;
}
