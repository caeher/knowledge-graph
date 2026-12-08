import type {
  VectorFilter,
  VectorFilterLeafOperator,
} from '@caeher/knowledge-graph-contracts';

import {
  isNumberKey,
  numberKey,
  toFloat,
  valueKey,
  valueToken,
} from './encode-metadata.js';

/** Chroma no puede preguntar si una clave existe, así que `exists` no se admite. */
export const SUPPORTED_FILTER_OPERATORS: readonly VectorFilterLeafOperator[] = [
  'eq',
  'ne',
  'in',
  'gt',
  'gte',
  'lt',
  'lte',
];

export type ChromaWhere = Readonly<Record<string, unknown>>;

const INVERSE = { gt: 'lte', gte: 'lt', lt: 'gte', lte: 'gt' } as const;

function combine(
  operator: '$and' | '$or',
  parts: readonly (ChromaWhere | boolean)[],
): ChromaWhere | boolean {
  const absorbing = operator === '$or';
  if (parts.includes(absorbing)) {
    return absorbing;
  }
  const conditions = parts.filter((part) => typeof part !== 'boolean');
  if (conditions.length === 0) {
    return !absorbing;
  }
  return conditions.length === 1 ? conditions[0]! : { [operator]: conditions };
}

/**
 * Traduce un filtro portable a `where`. Chroma no tiene negación ni listas vacías: la
 * negación baja hasta las hojas y las condiciones constantes se resuelven aquí.
 */
export async function compileVectorFilter(
  filter: VectorFilter,
  negated = false,
): Promise<ChromaWhere | boolean> {
  switch (filter.op) {
    case 'eq':
    case 'ne': {
      // `$ne` incluye los registros sin la clave, igual que el contrato.
      const operator = (filter.op === 'eq') === negated ? '$ne' : '$eq';
      return {
        [valueKey(filter.field.path)]: {
          [operator]: await valueToken(filter.value),
        },
      };
    }
    case 'in':
      return filter.values.length === 0
        ? negated
        : {
            [valueKey(filter.field.path)]: {
              [negated ? '$nin' : '$in']: await Promise.all(
                filter.values.map(valueToken),
              ),
            },
          };
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte': {
      const key = numberKey(filter.field.path);
      const value = toFloat(filter.value);
      return negated
        ? {
            $or: [
              { [key]: { [`$${INVERSE[filter.op]}`]: value } },
              { [isNumberKey(filter.field.path)]: { $ne: true } },
            ],
          }
        : { [key]: { [`$${filter.op}`]: value } };
    }
    case 'and':
    case 'or':
      return combine(
        (filter.op === 'and') === negated ? '$or' : '$and',
        await Promise.all(
          filter.filters.map((child) => compileVectorFilter(child, negated)),
        ),
      );
    case 'not':
      return compileVectorFilter(filter.filter, !negated);
    case 'exists':
      // El provider ya lo rechaza con un error de capacidad.
      throw new TypeError('Chroma does not support the "exists" operator.');
    default: {
      const _exhaustive: never = filter;
      return _exhaustive;
    }
  }
}
