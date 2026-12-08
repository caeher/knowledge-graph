import type {
  RelationshipEntityRef,
  SourceTextRange,
} from '@caeher/knowledge-graph-contracts';

export interface LocatedEntity {
  readonly entity: RelationshipEntityRef;
  readonly range: SourceTextRange;
}

function escapeRegExp(value: string): string {
  return value.replace(/[\\^$.*+?()[\]{}|]/gu, '\\$&');
}

/**
 * Apariciones de cada entidad en el chunk: las que indicó su extractor o, si no
 * las hay, las del label (o id) como palabra completa.
 */
export function locateEntitiesInText(
  text: string,
  entities: readonly RelationshipEntityRef[],
): readonly LocatedEntity[] {
  const located = new Map<string, LocatedEntity>();
  const add = (entity: RelationshipEntityRef, range: SourceTextRange) => {
    located.set(`${entity.id}:${String(range.start)}`, { entity, range });
  };
  for (const entity of entities) {
    if (entity.textRange !== undefined) {
      add(entity, entity.textRange);
      continue;
    }
    const needle = (entity.label ?? entity.id).trim();
    if (needle === '') {
      continue;
    }
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}_])${escapeRegExp(needle)}(?![\\p{L}\\p{N}_])`,
      'gu',
    );
    for (const match of text.matchAll(pattern)) {
      add(entity, {
        start: match.index,
        end: match.index + match[0].length,
      });
    }
  }
  return [...located.values()];
}

export function maxEntitiesForPairBudget(maxPairs: number): number {
  if (maxPairs <= 0) {
    return 0;
  }
  return Math.floor((1 + Math.sqrt(1 + 8 * maxPairs)) / 2);
}
