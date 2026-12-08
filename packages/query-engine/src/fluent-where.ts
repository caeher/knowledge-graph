import {
  isGraphStorageFilterScalar,
  KnowledgeGraphValidationError,
  matchesGraphStorageFilter,
  type GraphStorageFilter,
  type GraphStorageFilterScalar,
} from '@caeher/knowledge-graph-contracts';
import type { GraphNode } from '@caeher/knowledge-graph-graph-model';

import type {
  GraphFluentComparisonOperator,
  GraphFluentWherePredicate,
  GraphFluentWhereRecord,
} from './fluent-query-types.js';

/**
 * Predicado compilado. `matches` siempre es completo; `storageFilter` es la parte que
 * el almacenamiento puede aplicar y nunca descarta un nodo que cumpla `matches`.
 */
export interface ParsedFluentWhere {
  readonly matches: (node: GraphNode) => boolean;
  readonly storageFilter?: GraphStorageFilter | undefined;
  /** `true` si `storageFilter` equivale a `matches` y no queda nada por filtrar. */
  readonly fullyDelegated: boolean;
}

type FilterValue =
  GraphStorageFilterScalar | readonly GraphStorageFilterScalar[];

const COMPARISON_OPERATORS: ReadonlySet<string> = new Set([
  'eq',
  'ne',
  'gt',
  'gte',
  'lt',
  'lte',
  'in',
] satisfies readonly GraphFluentComparisonOperator[]);

const NODE_ROOT_FIELDS = ['id', 'type', 'label'] as const;

function isRootField(
  field: string,
): field is (typeof NODE_ROOT_FIELDS)[number] {
  return (NODE_ROOT_FIELDS as readonly string[]).includes(field);
}

function propertyFilter(
  path: string,
  operator: GraphFluentComparisonOperator,
  value: FilterValue,
): GraphStorageFilter {
  const field = { scope: 'properties', path } as const;
  if (operator === 'in') {
    return {
      op: 'in',
      field,
      values: Array.isArray(value)
        ? (value as readonly GraphStorageFilterScalar[])
        : [value as GraphStorageFilterScalar],
    };
  }
  if (operator === 'eq' || operator === 'ne') {
    return { op: operator, field, value: value as GraphStorageFilterScalar };
  }
  return { op: operator, field, value: value as number };
}

function delegated(filter: GraphStorageFilter): ParsedFluentWhere {
  return {
    matches: (node) => matchesGraphStorageFilter(filter, node),
    storageFilter: filter,
    fullyDelegated: true,
  };
}

function parseComparison(
  field: string,
  operator: GraphFluentComparisonOperator,
  value: FilterValue,
): ParsedFluentWhere {
  const filter = propertyFilter(field, operator, value);
  if (!isRootField(field)) {
    return delegated(filter);
  }
  // Los campos raíz no son direccionables en el filtro portable: se evalúan aquí
  // con la misma semántica, presentándolos como una propiedad.
  return {
    matches: (node) =>
      matchesGraphStorageFilter(filter, {
        properties: { [field]: node[field] },
        metadata: {},
      }),
    fullyDelegated: false,
  };
}

function parseField(
  field: string,
  value: GraphFluentWhereRecord[string],
): ParsedFluentWhere {
  if (value === null || typeof value !== 'object') {
    return parseComparison(field, 'eq', value);
  }
  if (Array.isArray(value)) {
    if (value.every((item) => isGraphStorageFilterScalar(item))) {
      return parseComparison(field, 'in', value);
    }
  } else {
    const entries = Object.entries(value).filter(
      (entry) => entry[1] !== undefined,
    );
    if (
      entries.length > 0 &&
      entries.every(([operator]) => COMPARISON_OPERATORS.has(operator))
    ) {
      return combineAnd(
        entries.map(([operator, expected]) =>
          parseComparison(
            field,
            operator as GraphFluentComparisonOperator,
            expected as FilterValue,
          ),
        ),
      );
    }
  }
  throw new KnowledgeGraphValidationError([
    {
      path: `where.${field}`,
      reason: `Unsupported where value for field "${field}" in fluent query predicate.`,
    },
  ]);
}

function joinFilters(
  op: 'and' | 'or',
  filters: readonly GraphStorageFilter[],
): GraphStorageFilter | undefined {
  return filters.length <= 1 ? filters[0] : { op, filters };
}

function combineAnd(parts: readonly ParsedFluentWhere[]): ParsedFluentWhere {
  // Delegar solo algunas condiciones de un AND es seguro: el resto se aplica después.
  return {
    matches: (node) => parts.every((part) => part.matches(node)),
    storageFilter: joinFilters(
      'and',
      parts.flatMap((part) => part.storageFilter ?? []),
    ),
    fullyDelegated: parts.every((part) => part.fullyDelegated),
  };
}

function combineOr(parts: readonly ParsedFluentWhere[]): ParsedFluentWhere {
  const filters = parts.flatMap((part) => part.storageFilter ?? []);
  // Si una rama no es delegable, filtrar por las demás perdería sus resultados.
  const delegable = parts.length > 0 && filters.length === parts.length;
  return {
    matches: (node) => parts.some((part) => part.matches(node)),
    storageFilter: delegable ? joinFilters('or', filters) : undefined,
    fullyDelegated: delegable && parts.every((part) => part.fullyDelegated),
  };
}

function negate(inner: ParsedFluentWhere): ParsedFluentWhere {
  const matches = (node: GraphNode) => !inner.matches(node);
  // Negar un filtro parcial descartaría nodos válidos.
  return inner.fullyDelegated && inner.storageFilter !== undefined
    ? {
        matches,
        storageFilter: { op: 'not', filter: inner.storageFilter },
        fullyDelegated: true,
      }
    : { matches, fullyDelegated: false };
}

function parsePredicate(
  predicate: GraphFluentWherePredicate,
): ParsedFluentWhere {
  if ('op' in predicate && typeof predicate.op === 'string') {
    return delegated(predicate as GraphStorageFilter);
  }
  if ('and' in predicate && Array.isArray(predicate.and)) {
    return combineAnd(
      (predicate.and as readonly GraphFluentWherePredicate[]).map(
        parsePredicate,
      ),
    );
  }
  if ('or' in predicate && Array.isArray(predicate.or)) {
    return combineOr(
      (predicate.or as readonly GraphFluentWherePredicate[]).map(
        parsePredicate,
      ),
    );
  }
  if (
    'not' in predicate &&
    predicate.not !== null &&
    typeof predicate.not === 'object'
  ) {
    return negate(parsePredicate(predicate.not as GraphFluentWherePredicate));
  }
  return combineAnd(
    Object.entries(predicate as GraphFluentWhereRecord)
      .filter((entry) => entry[1] !== undefined)
      .map(([field, value]) => parseField(field, value)),
  );
}

export function parseFluentWhereClauses(
  clauses: readonly GraphFluentWherePredicate[] | undefined,
): ParsedFluentWhere {
  return combineAnd((clauses ?? []).map(parsePredicate));
}
