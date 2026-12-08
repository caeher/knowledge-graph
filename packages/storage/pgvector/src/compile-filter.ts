import type { VectorFilter } from '@caeher/knowledge-graph-contracts';

/** Acumula los valores de una consulta y devuelve su marcador `$n`. */
export class SqlParameters {
  readonly values: unknown[] = [];

  add(value: unknown): string {
    this.values.push(value);
    return `$${String(this.values.length)}`;
  }
}

function pathSegments(path: string): readonly string[] {
  return path.split('.').filter((segment) => segment.length > 0);
}

/** `->` con texto no entra en listas, igual que la lectura de campos del contrato. */
function compilePath(path: string, parameters: SqlParameters): string {
  return pathSegments(path).reduce(
    (expression, segment) =>
      `${expression} -> ${parameters.add(segment)}::text`,
    'metadata',
  );
}

/** Documento mínimo que contiene el valor, para que `@>` use el índice GIN. */
function containment(path: string, value: unknown): string {
  return JSON.stringify(
    pathSegments(path).reduceRight<unknown>(
      (nested, segment) => Object.fromEntries([[segment, nested]]),
      value,
    ),
  );
}

const COMPARISONS = { gt: '>', gte: '>=', lt: '<', lte: '<=' } as const;

/**
 * Traduce un filtro portable a SQL. Los valores y las rutas viajan como parámetros y cada
 * predicado es verdadero o falso, nunca nulo, para que `NOT` coincida con el contrato.
 */
export function compileVectorFilter(
  filter: VectorFilter,
  parameters: SqlParameters,
): string {
  switch (filter.op) {
    case 'eq':
      return `metadata @> ${parameters.add(containment(filter.field.path, filter.value))}::jsonb`;
    case 'ne':
      return `NOT (metadata @> ${parameters.add(containment(filter.field.path, filter.value))}::jsonb)`;
    case 'in':
      return `metadata @> ANY (${parameters.add(
        filter.values.map((value) => containment(filter.field.path, value)),
      )}::text[]::jsonb[])`;
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte': {
      const field = compilePath(filter.field.path, parameters);
      const value = parameters.add(JSON.stringify(filter.value));
      return `COALESCE(jsonb_typeof(${field}) = 'number' AND (${field}) ${COMPARISONS[filter.op]} ${value}::jsonb, false)`;
    }
    case 'exists':
      return `(${compilePath(filter.field.path, parameters)}) IS NOT NULL`;
    case 'and':
    case 'or': {
      if (filter.filters.length === 0) {
        return filter.op === 'and' ? 'true' : 'false';
      }
      const joiner = filter.op === 'and' ? ' AND ' : ' OR ';
      return `(${filter.filters
        .map((child) => compileVectorFilter(child, parameters))
        .join(joiner)})`;
    }
    case 'not':
      return `NOT (${compileVectorFilter(filter.filter, parameters)})`;
    default: {
      const _exhaustive: never = filter;
      return _exhaustive;
    }
  }
}
