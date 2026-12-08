import type { JsonValue } from '@caeher/knowledge-graph-graph-model';

/** Valor escalar admitido en predicados de filtro portables. */
export type GraphStorageFilterScalar = string | number | boolean | null;

/** Campo indexable dentro de un nodo, arista o documento persistido. */
export type GraphStorageFieldScope = 'properties' | 'metadata' | 'content';

export interface GraphStorageFieldRef {
  readonly scope: GraphStorageFieldScope;
  readonly path: string;
}

export type GraphStorageFilter =
  | {
      readonly op: 'eq';
      readonly field: GraphStorageFieldRef;
      readonly value: GraphStorageFilterScalar;
    }
  | {
      readonly op: 'ne';
      readonly field: GraphStorageFieldRef;
      readonly value: GraphStorageFilterScalar;
    }
  | {
      readonly op: 'in';
      readonly field: GraphStorageFieldRef;
      readonly values: readonly GraphStorageFilterScalar[];
    }
  | {
      readonly op: 'gt';
      readonly field: GraphStorageFieldRef;
      readonly value: number;
    }
  | {
      readonly op: 'gte';
      readonly field: GraphStorageFieldRef;
      readonly value: number;
    }
  | {
      readonly op: 'lt';
      readonly field: GraphStorageFieldRef;
      readonly value: number;
    }
  | {
      readonly op: 'lte';
      readonly field: GraphStorageFieldRef;
      readonly value: number;
    }
  | {
      readonly op: 'exists';
      readonly field: GraphStorageFieldRef;
    }
  | { readonly op: 'and'; readonly filters: readonly GraphStorageFilter[] }
  | { readonly op: 'or'; readonly filters: readonly GraphStorageFilter[] }
  | { readonly op: 'not'; readonly filter: GraphStorageFilter };

/** Lee un valor anidado simple (`a.b.c`) dentro de un objeto de campos. */
export function readGraphStorageField(
  scope: GraphStorageFieldScope,
  path: string,
  record: Readonly<{
    readonly properties: Record<string, JsonValue>;
    readonly metadata: Record<string, JsonValue>;
    readonly content?: string | undefined;
  }>,
): JsonValue | undefined {
  const root =
    scope === 'properties'
      ? record.properties
      : scope === 'metadata'
        ? record.metadata
        : undefined;
  if (scope === 'content') {
    return record.content;
  }
  const segments = path.split('.').filter((segment) => segment.length > 0);
  let current: JsonValue | undefined = root;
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

export function isGraphStorageFilterScalar(
  value: JsonValue | undefined,
): value is GraphStorageFilterScalar {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

export function matchesGraphStorageFilter(
  filter: GraphStorageFilter,
  record: Readonly<{
    readonly properties: Record<string, JsonValue>;
    readonly metadata: Record<string, JsonValue>;
    readonly content?: string | undefined;
  }>,
): boolean {
  switch (filter.op) {
    case 'eq': {
      const actual = readGraphStorageField(
        filter.field.scope,
        filter.field.path,
        record,
      );
      return actual === filter.value;
    }
    case 'ne': {
      const actual = readGraphStorageField(
        filter.field.scope,
        filter.field.path,
        record,
      );
      return actual !== filter.value;
    }
    case 'in': {
      const actual = readGraphStorageField(
        filter.field.scope,
        filter.field.path,
        record,
      );
      return filter.values.some((candidate) => candidate === actual);
    }
    case 'gt': {
      const actual = readGraphStorageField(
        filter.field.scope,
        filter.field.path,
        record,
      );
      return typeof actual === 'number' && actual > filter.value;
    }
    case 'gte': {
      const actual = readGraphStorageField(
        filter.field.scope,
        filter.field.path,
        record,
      );
      return typeof actual === 'number' && actual >= filter.value;
    }
    case 'lt': {
      const actual = readGraphStorageField(
        filter.field.scope,
        filter.field.path,
        record,
      );
      return typeof actual === 'number' && actual < filter.value;
    }
    case 'lte': {
      const actual = readGraphStorageField(
        filter.field.scope,
        filter.field.path,
        record,
      );
      return typeof actual === 'number' && actual <= filter.value;
    }
    case 'exists': {
      const actual = readGraphStorageField(
        filter.field.scope,
        filter.field.path,
        record,
      );
      return actual !== undefined;
    }
    case 'and':
      return filter.filters.every((child) =>
        matchesGraphStorageFilter(child, record),
      );
    case 'or':
      return filter.filters.some((child) =>
        matchesGraphStorageFilter(child, record),
      );
    case 'not':
      return !matchesGraphStorageFilter(filter.filter, record);
    default: {
      const _exhaustive: never = filter;
      return _exhaustive;
    }
  }
}
