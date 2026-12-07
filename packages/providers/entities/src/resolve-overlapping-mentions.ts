import type {
  EntityExtractionMethod,
  EntityMention,
} from '@knowledge-graph/contracts';

const METHOD_PRIORITY: Record<EntityExtractionMethod, number> = {
  dictionary: 3,
  rules: 2,
  llm: 1,
};

/**
 * Fusiona menciones de varios extractores eliminando solapes según confianza,
 * longitud y prioridad de método.
 */
export function resolveOverlappingEntityMentions(
  mentions: readonly EntityMention[],
): readonly EntityMention[] {
  if (mentions.length <= 1) {
    return mentions;
  }

  const sorted = [...mentions].sort((left, right) => {
    const spanLeft = left.range.end - left.range.start;
    const spanRight = right.range.end - right.range.start;
    if (left.range.start !== right.range.start) {
      return left.range.start - right.range.start;
    }
    if (spanLeft !== spanRight) {
      return spanRight - spanLeft;
    }
    if (right.confidence !== left.confidence) {
      return right.confidence - left.confidence;
    }
    return methodPriority(right.method) - methodPriority(left.method);
  });

  const kept: EntityMention[] = [];

  for (const candidate of sorted) {
    const conflict = kept.find((existing) =>
      rangesOverlap(existing.range, candidate.range),
    );
    if (conflict === undefined) {
      kept.push(candidate);
      continue;
    }
    const winner = pickWinner(conflict, candidate);
    const loserIndex = kept.indexOf(conflict);
    if (winner === candidate) {
      kept[loserIndex] = candidate;
    }
  }

  return kept.sort((left, right) => left.range.start - right.range.start);
}

function pickWinner(left: EntityMention, right: EntityMention): EntityMention {
  const leftContainsRight = containsRange(left.range, right.range);
  const rightContainsLeft = containsRange(right.range, left.range);
  if (rightContainsLeft && !leftContainsRight) {
    return right;
  }
  if (leftContainsRight && !rightContainsLeft) {
    return left;
  }
  if (right.confidence !== left.confidence) {
    return right.confidence > left.confidence ? right : left;
  }
  const spanLeft = left.range.end - left.range.start;
  const spanRight = right.range.end - right.range.start;
  if (spanRight !== spanLeft) {
    return spanRight > spanLeft ? right : left;
  }
  const rightPriority = methodPriority(right.method);
  const leftPriority = methodPriority(left.method);
  if (rightPriority !== leftPriority) {
    return rightPriority > leftPriority ? right : left;
  }
  return left;
}

function methodPriority(method: EntityExtractionMethod): number {
  switch (method) {
    case 'dictionary':
      return METHOD_PRIORITY.dictionary;
    case 'rules':
      return METHOD_PRIORITY.rules;
    case 'llm':
      return METHOD_PRIORITY.llm;
    default: {
      const exhaustive: never = method;
      return exhaustive;
    }
  }
}

function rangesOverlap(
  left: { readonly start: number; readonly end: number },
  right: { readonly start: number; readonly end: number },
): boolean {
  return left.start < right.end && right.start < left.end;
}

function containsRange(
  outer: { readonly start: number; readonly end: number },
  inner: { readonly start: number; readonly end: number },
): boolean {
  return outer.start <= inner.start && outer.end >= inner.end;
}
