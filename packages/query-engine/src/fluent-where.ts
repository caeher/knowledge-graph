import {
  isGraphStorageFilterScalar,
  matchesGraphStorageFilter,
  type GraphStorageFilter,
  type GraphStorageFilterScalar,
} from '@knowledge-graph/contracts';
import type { GraphNode } from '@knowledge-graph/graph-model';

import type {
  GraphFluentComparisonOperator,
  GraphFluentWherePredicate,
  GraphFluentWhereRecord,
} from './fluent-query-types.js';

export type FluentNodePredicate = (node: GraphNode) => boolean;

export interface ParsedFluentWhere {
  readonly storageFilter?: GraphStorageFilter | undefined;
  readonly memoryPredicates: readonly FluentNodePredicate[];
}

const NODE_ROOT_FIELDS = new Set(['id', 'type', 'label']);

function isWhereScalarValue(
  value: GraphFluentWhereRecord[string],
): value is GraphStorageFilterScalar {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

function isComparisonMap(
  value: unknown,
): value is Partial<
  Record<GraphFluentComparisonOperator, GraphStorageFilterScalar>
> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  return Object.keys(value).every((key) =>
    ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'in'].includes(key),
  );
}

function scalarPredicate(
  field: string,
  operator: GraphFluentComparisonOperator,
  expected: GraphStorageFilterScalar | readonly GraphStorageFilterScalar[],
): (node: GraphNode) => boolean {
  return (node) => {
    const actual = readNodeField(node, field);
    switch (operator) {
      case 'eq':
        return actual === expected;
      case 'ne':
        return actual !== expected;
      case 'gt':
        return (
          typeof actual === 'number' &&
          typeof expected === 'number' &&
          actual > expected
        );
      case 'gte':
        return (
          typeof actual === 'number' &&
          typeof expected === 'number' &&
          actual >= expected
        );
      case 'lt':
        return (
          typeof actual === 'number' &&
          typeof expected === 'number' &&
          actual < expected
        );
      case 'lte':
        return (
          typeof actual === 'number' &&
          typeof expected === 'number' &&
          actual <= expected
        );
      case 'in': {
        const values = Array.isArray(expected) ? expected : [expected];
        return values.some((candidate) => candidate === actual);
      }
      default: {
        const _exhaustive: never = operator;
        return _exhaustive;
      }
    }
  };
}

function readNodeField(
  node: GraphNode,
  field: string,
): string | number | boolean | null | undefined {
  if (field === 'id') {
    return node.id;
  }
  if (field === 'type') {
    return node.type;
  }
  if (field === 'label') {
    return node.label;
  }
  const value = node.properties[field];
  if (isGraphStorageFilterScalar(value)) {
    return value;
  }
  return undefined;
}

function propertyStorageFilter(
  field: string,
  operator: GraphFluentComparisonOperator,
  value: GraphStorageFilterScalar | readonly GraphStorageFilterScalar[],
): GraphStorageFilter {
  const path = field;
  switch (operator) {
    case 'eq':
      return {
        op: 'eq',
        field: { scope: 'properties', path },
        value: value as GraphStorageFilterScalar,
      };
    case 'ne':
      return {
        op: 'ne',
        field: { scope: 'properties', path },
        value: value as GraphStorageFilterScalar,
      };
    case 'gt':
      return {
        op: 'gt',
        field: { scope: 'properties', path },
        value: value as number,
      };
    case 'gte':
      return {
        op: 'gte',
        field: { scope: 'properties', path },
        value: value as number,
      };
    case 'lt':
      return {
        op: 'lt',
        field: { scope: 'properties', path },
        value: value as number,
      };
    case 'lte':
      return {
        op: 'lte',
        field: { scope: 'properties', path },
        value: value as number,
      };
    case 'in':
      return {
        op: 'in',
        field: { scope: 'properties', path },
        values: (Array.isArray(value)
          ? value
          : [value]) as readonly GraphStorageFilterScalar[],
      };
    default: {
      const _exhaustive: never = operator;
      return _exhaustive;
    }
  }
}

function parseRecordPredicate(
  record: GraphFluentWhereRecord,
): ParsedFluentWhere {
  const storageFilters: GraphStorageFilter[] = [];
  const memoryPredicates: FluentNodePredicate[] = [];

  for (const [field, rawValue] of Object.entries(record)) {
    if (rawValue === undefined) {
      continue;
    }
    if (
      Array.isArray(rawValue) &&
      rawValue.every((item) => isGraphStorageFilterScalar(item))
    ) {
      const predicate = scalarPredicate(field, 'in', rawValue);
      if (NODE_ROOT_FIELDS.has(field)) {
        memoryPredicates.push(predicate);
      } else {
        storageFilters.push(propertyStorageFilter(field, 'in', rawValue));
      }
      continue;
    }
    if (isWhereScalarValue(rawValue)) {
      const predicate = scalarPredicate(field, 'eq', rawValue);
      if (NODE_ROOT_FIELDS.has(field)) {
        memoryPredicates.push(predicate);
      } else {
        storageFilters.push(propertyStorageFilter(field, 'eq', rawValue));
      }
      continue;
    }
    if (isComparisonMap(rawValue)) {
      for (const [operator, expected] of Object.entries(rawValue)) {
        if (expected === undefined) {
          continue;
        }
        const op = operator as GraphFluentComparisonOperator;
        if (NODE_ROOT_FIELDS.has(field)) {
          memoryPredicates.push(scalarPredicate(field, op, expected));
        } else {
          storageFilters.push(propertyStorageFilter(field, op, expected));
        }
      }
      continue;
    }
    throw new TypeError(
      `Unsupported where value for field "${field}" in fluent query predicate.`,
    );
  }

  let storageFilter: GraphStorageFilter | undefined;
  if (storageFilters.length === 1) {
    storageFilter = storageFilters[0];
  } else if (storageFilters.length > 1) {
    storageFilter = { op: 'and', filters: storageFilters };
  }

  return { storageFilter, memoryPredicates };
}

function isGraphStorageFilterShape(
  value: GraphFluentWherePredicate,
): value is GraphStorageFilter {
  return typeof value === 'object' && value !== null && 'op' in value;
}

function isLogicalAnd(
  value: GraphFluentWherePredicate,
): value is { readonly and: readonly GraphFluentWherePredicate[] } {
  return typeof value === 'object' && value !== null && 'and' in value;
}

function isLogicalOr(
  value: GraphFluentWherePredicate,
): value is { readonly or: readonly GraphFluentWherePredicate[] } {
  return typeof value === 'object' && value !== null && 'or' in value;
}

function isLogicalNot(
  value: GraphFluentWherePredicate,
): value is { readonly not: GraphFluentWherePredicate } {
  return typeof value === 'object' && value !== null && 'not' in value;
}

function parsePredicate(
  predicate: GraphFluentWherePredicate,
): ParsedFluentWhere {
  if (isGraphStorageFilterShape(predicate)) {
    return {
      storageFilter: predicate,
      memoryPredicates: [(node) => matchesGraphStorageFilter(predicate, node)],
    };
  }
  if (isLogicalAnd(predicate)) {
    const parts = predicate.and.map((child) => parsePredicate(child));
    return combineParsedWhere(parts, 'and');
  }
  if (isLogicalOr(predicate)) {
    const parts = predicate.or.map((child) => parsePredicate(child));
    return combineParsedWhere(parts, 'or');
  }
  if (isLogicalNot(predicate)) {
    const inner = parsePredicate(predicate.not);
    return {
      storageFilter: inner.storageFilter,
      memoryPredicates: [
        (node) => !inner.memoryPredicates.every((fn) => fn(node)),
      ],
    };
  }
  return parseRecordPredicate(predicate);
}

function combineParsedWhere(
  parts: readonly ParsedFluentWhere[],
  mode: 'and' | 'or',
): ParsedFluentWhere {
  const storageFilters = parts
    .map((part) => part.storageFilter)
    .filter((filter): filter is GraphStorageFilter => filter !== undefined);
  let storageFilter: GraphStorageFilter | undefined;
  if (storageFilters.length === 1) {
    storageFilter = storageFilters[0];
  } else if (storageFilters.length > 1) {
    storageFilter = { op: mode, filters: storageFilters };
  }

  const memoryPredicates: FluentNodePredicate[] = [
    (node) => {
      if (mode === 'and') {
        return parts.every((part) =>
          part.memoryPredicates.every((fn) => fn(node)),
        );
      }
      return parts.some((part) =>
        part.memoryPredicates.every((fn) => fn(node)),
      );
    },
  ];

  return { storageFilter, memoryPredicates };
}

export function parseFluentWhereClauses(
  clauses: readonly GraphFluentWherePredicate[] | undefined,
): ParsedFluentWhere {
  if (clauses === undefined || clauses.length === 0) {
    return { memoryPredicates: [] };
  }
  const parts = clauses.map((clause) => parsePredicate(clause));
  return combineParsedWhere(parts, 'and');
}

export function matchesParsedFluentWhere(
  parsed: ParsedFluentWhere,
  node: GraphNode,
): boolean {
  if (
    parsed.storageFilter !== undefined &&
    !matchesGraphStorageFilter(parsed.storageFilter, node)
  ) {
    return false;
  }
  return parsed.memoryPredicates.every((predicate) => predicate(node));
}
