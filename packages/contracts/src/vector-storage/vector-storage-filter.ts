import type { JsonValue } from '@caeher/knowledge-graph-graph-model';

/** Valor escalar admitido en predicados de filtro portables sobre metadatos. */
export type VectorFilterScalar = string | number | boolean | null;

/** Operadores de hoja del lenguaje de filtros vectoriales portables. */
export type VectorFilterLeafOperator =
  'eq' | 'ne' | 'in' | 'gt' | 'gte' | 'lt' | 'lte' | 'exists';

export interface VectorMetadataFieldRef {
  readonly path: string;
}

export type VectorFilter =
  | {
      readonly op: 'eq';
      readonly field: VectorMetadataFieldRef;
      readonly value: VectorFilterScalar;
    }
  | {
      readonly op: 'ne';
      readonly field: VectorMetadataFieldRef;
      readonly value: VectorFilterScalar;
    }
  | {
      readonly op: 'in';
      readonly field: VectorMetadataFieldRef;
      readonly values: readonly VectorFilterScalar[];
    }
  | {
      readonly op: 'gt';
      readonly field: VectorMetadataFieldRef;
      readonly value: number;
    }
  | {
      readonly op: 'gte';
      readonly field: VectorMetadataFieldRef;
      readonly value: number;
    }
  | {
      readonly op: 'lt';
      readonly field: VectorMetadataFieldRef;
      readonly value: number;
    }
  | {
      readonly op: 'lte';
      readonly field: VectorMetadataFieldRef;
      readonly value: number;
    }
  | {
      readonly op: 'exists';
      readonly field: VectorMetadataFieldRef;
    }
  | { readonly op: 'and'; readonly filters: readonly VectorFilter[] }
  | { readonly op: 'or'; readonly filters: readonly VectorFilter[] }
  | { readonly op: 'not'; readonly filter: VectorFilter };

/** Lee un valor anidado (`a.b.c`) dentro de metadatos de un vector. */
export function readVectorMetadataField(
  path: string,
  metadata: Readonly<Record<string, JsonValue>>,
): JsonValue | undefined {
  const segments = path.split('.').filter((segment) => segment.length > 0);
  let current: JsonValue | undefined = metadata;
  for (const segment of segments) {
    if (
      current === null ||
      typeof current !== 'object' ||
      Array.isArray(current)
    ) {
      return undefined;
    }
    current = (current as Record<string, JsonValue>)[segment];
  }
  return current;
}

export function isVectorFilterScalar(
  value: JsonValue | undefined,
): value is VectorFilterScalar {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

/** Recolecta los operadores de hoja usados en un filtro (sin duplicados). */
export function collectVectorFilterLeafOperators(
  filter: VectorFilter,
): readonly VectorFilterLeafOperator[] {
  switch (filter.op) {
    case 'and':
      return [
        ...new Set(
          filter.filters.flatMap((child) =>
            collectVectorFilterLeafOperators(child),
          ),
        ),
      ];
    case 'or':
      return [
        ...new Set(
          filter.filters.flatMap((child) =>
            collectVectorFilterLeafOperators(child),
          ),
        ),
      ];
    case 'not':
      return collectVectorFilterLeafOperators(filter.filter);
    case 'eq':
    case 'ne':
    case 'in':
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte':
    case 'exists':
      return [filter.op];
    default: {
      const _exhaustive: never = filter;
      return _exhaustive;
    }
  }
}

export function matchesVectorStorageFilter(
  filter: VectorFilter,
  metadata: Readonly<Record<string, JsonValue>>,
): boolean {
  switch (filter.op) {
    case 'eq': {
      const actual = readVectorMetadataField(filter.field.path, metadata);
      return actual === filter.value;
    }
    case 'ne': {
      const actual = readVectorMetadataField(filter.field.path, metadata);
      return actual !== filter.value;
    }
    case 'in': {
      const actual = readVectorMetadataField(filter.field.path, metadata);
      return filter.values.some((candidate) => candidate === actual);
    }
    case 'gt': {
      const actual = readVectorMetadataField(filter.field.path, metadata);
      return typeof actual === 'number' && actual > filter.value;
    }
    case 'gte': {
      const actual = readVectorMetadataField(filter.field.path, metadata);
      return typeof actual === 'number' && actual >= filter.value;
    }
    case 'lt': {
      const actual = readVectorMetadataField(filter.field.path, metadata);
      return typeof actual === 'number' && actual < filter.value;
    }
    case 'lte': {
      const actual = readVectorMetadataField(filter.field.path, metadata);
      return typeof actual === 'number' && actual <= filter.value;
    }
    case 'exists': {
      const actual = readVectorMetadataField(filter.field.path, metadata);
      return actual !== undefined;
    }
    case 'and':
      return filter.filters.every((child) =>
        matchesVectorStorageFilter(child, metadata),
      );
    case 'or':
      return filter.filters.some((child) =>
        matchesVectorStorageFilter(child, metadata),
      );
    case 'not':
      return !matchesVectorStorageFilter(filter.filter, metadata);
    default: {
      const _exhaustive: never = filter;
      return _exhaustive;
    }
  }
}
