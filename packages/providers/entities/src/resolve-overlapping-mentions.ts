import {
  compareIds,
  type EntityExtractionMethod,
  type EntityMention,
} from '@caeher/knowledge-graph-contracts';

const METHOD_PRIORITY: Record<EntityExtractionMethod, number> = {
  dictionary: 3,
  rules: 2,
  llm: 1,
};

/**
 * Fusiona menciones de varios extractores sin dejar solapes. Se prefiere la mención más
 * amplia cuando contiene a otra y, si solo se cruzan, la de mayor confianza, longitud y
 * prioridad de método. El resultado no depende del orden de entrada.
 */
export function resolveOverlappingEntityMentions(
  mentions: readonly EntityMention[],
): readonly EntityMention[] {
  const ranked = mentions
    .map((mention) => ({
      mention,
      contained: mentions.some((other) =>
        strictlyContains(other.range, mention.range),
      ),
    }))
    .sort(
      (left, right) =>
        Number(left.contained) - Number(right.contained) ||
        compareStrength(left.mention, right.mention),
    );

  const kept: EntityMention[] = [];
  for (const { mention } of ranked) {
    if (!kept.some((other) => rangesOverlap(other.range, mention.range))) {
      kept.push(mention);
    }
  }
  return kept.sort((left, right) => left.range.start - right.range.start);
}

function compareStrength(left: EntityMention, right: EntityMention): number {
  return (
    right.confidence - left.confidence ||
    spanOf(right) - spanOf(left) ||
    methodPriority(right.method) - methodPriority(left.method) ||
    left.range.start - right.range.start ||
    compareIds(left.type, right.type) ||
    compareIds(left.provider, right.provider)
  );
}

function spanOf(mention: EntityMention): number {
  return mention.range.end - mention.range.start;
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

function strictlyContains(
  outer: { readonly start: number; readonly end: number },
  inner: { readonly start: number; readonly end: number },
): boolean {
  return (
    outer.start <= inner.start &&
    outer.end >= inner.end &&
    outer.end - outer.start > inner.end - inner.start
  );
}
