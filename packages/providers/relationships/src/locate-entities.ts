import type {
  RelationshipEntityRef,
  SourceTextRange,
} from '@knowledge-graph/contracts';

export interface LocatedEntity {
  readonly entity: RelationshipEntityRef;
  readonly range: SourceTextRange;
}

function escapeRegExp(value: string): string {
  return value.replace(/[\\^$.*+?()[\]{}|]/gu, '\\$&');
}

/** Primera aparición del label (o id) como término acotado en el chunk. */
export function locateEntitiesInText(
  text: string,
  entities: readonly RelationshipEntityRef[],
): readonly LocatedEntity[] {
  const located: LocatedEntity[] = [];
  const used = new Set<string>();
  for (const entity of entities) {
    const needle = (entity.label ?? entity.id).trim();
    if (needle === '') {
      continue;
    }
    const pattern = new RegExp(escapeRegExp(needle), 'gu');
    for (const match of text.matchAll(pattern)) {
      const range = {
        start: match.index,
        end: match.index + match[0].length,
      };
      const key = `${entity.id}:${String(range.start)}`;
      if (used.has(key)) {
        continue;
      }
      used.add(key);
      located.push({ entity, range });
      break;
    }
  }
  return located;
}

export function maxEntitiesForPairBudget(maxPairs: number): number {
  if (maxPairs <= 0) {
    return 0;
  }
  return Math.floor((1 + Math.sqrt(1 + 8 * maxPairs)) / 2);
}
