import type { VectorFilter } from '@caeher/knowledge-graph-contracts';

import { existsToken, numberKey, valueToken } from './facets.js';

export type QdrantCondition =
  | {
      readonly key: string;
      readonly match:
        { readonly value: string } | { readonly any: readonly string[] };
    }
  | {
      readonly key: string;
      readonly range: Readonly<
        Partial<Record<'gt' | 'gte' | 'lt' | 'lte', number>>
      >;
    }
  | QdrantFilter;

export interface QdrantFilter {
  readonly must?: readonly QdrantCondition[];
  readonly should?: readonly QdrantCondition[];
  readonly must_not?: readonly QdrantCondition[];
}

export const FACETS_FIELD = 'facets';

export function numberField(path: string): string {
  return `numbers."${numberKey(path)}"`;
}

/** Traduce un filtro portable a condiciones sobre los campos derivados. */
export async function compileVectorFilter(
  filter: VectorFilter,
): Promise<QdrantCondition> {
  switch (filter.op) {
    case 'eq':
      return {
        key: FACETS_FIELD,
        match: { value: await valueToken(filter.field.path, filter.value) },
      };
    case 'ne':
      return {
        must_not: [await compileVectorFilter({ ...filter, op: 'eq' })],
      };
    case 'in':
      return {
        key: FACETS_FIELD,
        match: {
          any: await Promise.all(
            filter.values.map((value) => valueToken(filter.field.path, value)),
          ),
        },
      };
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte':
      return {
        key: numberField(filter.field.path),
        range: { [filter.op]: filter.value },
      };
    case 'exists':
      return {
        key: FACETS_FIELD,
        match: { value: existsToken(filter.field.path) },
      };
    case 'and':
      return {
        must: await Promise.all(filter.filters.map(compileVectorFilter)),
      };
    case 'or':
      // Qdrant interpreta `should: []` como verdadero.
      return filter.filters.length === 0
        ? { key: FACETS_FIELD, match: { any: [] } }
        : {
            should: await Promise.all(filter.filters.map(compileVectorFilter)),
          };
    case 'not':
      return { must_not: [await compileVectorFilter(filter.filter)] };
    default: {
      const _exhaustive: never = filter;
      return _exhaustive;
    }
  }
}
