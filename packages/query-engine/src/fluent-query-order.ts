import {
  compareIds,
  KnowledgeGraphValidationError,
  type AnalyticsAlgorithm,
} from '@caeher/knowledge-graph-contracts';
import type { GraphNode } from '@caeher/knowledge-graph-graph-model';

import { isMetricOrderField } from './fluent-metrics.js';
import type { GraphFluentOrderBy } from './fluent-query-types.js';

/** `null` representa un valor ausente o no ordenable; siempre va al final. */
type OrderValue = string | number | null;

/** Posición de un nodo en el orden: valores de `orderBy` y, como desempate, su id. */
interface OrderKey {
  readonly values: readonly OrderValue[];
  readonly id: string;
}

const CURSOR_PREFIX = 'order:';

function readOrderValue(
  node: GraphNode,
  { field }: GraphFluentOrderBy,
  scores:
    ReadonlyMap<AnalyticsAlgorithm, ReadonlyMap<string, number>> | undefined,
): OrderValue {
  if (isMetricOrderField(field)) {
    const value = scores?.get(field.metric)?.get(node.id);
    return value === undefined ? null : value;
  }
  const value =
    typeof field === 'object' ? node.properties[field.property] : node[field];
  if (typeof value === 'string' || typeof value === 'number') {
    return value;
  }
  return typeof value === 'boolean' ? Number(value) : null;
}

function compareValues(
  left: OrderValue,
  right: OrderValue,
  direction: 'asc' | 'desc',
): number {
  if (left === null || right === null) {
    return Number(left === null) - Number(right === null);
  }
  let result: number;
  if (typeof left === 'number' && typeof right === 'number') {
    result = left - right;
  } else if (typeof left === 'string' && typeof right === 'string') {
    result = compareIds(left, right);
  } else {
    result = typeof left === 'number' ? -1 : 1;
  }
  return direction === 'desc' ? -result : result;
}

function invalidCursor(): KnowledgeGraphValidationError {
  return new KnowledgeGraphValidationError([
    {
      path: 'after',
      reason: 'The cursor does not belong to a query with this orderBy.',
    },
  ]);
}

/** Orden total de los resultados y cursores coherentes con él. */
export function createNodeOrder(
  orderBy: readonly GraphFluentOrderBy[] | undefined,
  scores?:
    ReadonlyMap<AnalyticsAlgorithm, ReadonlyMap<string, number>> | undefined,
) {
  const orders = orderBy ?? [];
  const keyOf = (node: GraphNode): OrderKey => ({
    values: orders.map((order) => readOrderValue(node, order, scores)),
    id: node.id,
  });
  const compare = (left: OrderKey, right: OrderKey): number => {
    for (const [index, order] of orders.entries()) {
      const result = compareValues(
        left.values[index] ?? null,
        right.values[index] ?? null,
        order.direction ?? 'asc',
      );
      if (result !== 0) {
        return result;
      }
    }
    return compareIds(left.id, right.id);
  };
  const decode = (cursor: string): OrderKey => {
    if (orders.length === 0) {
      return { values: [], id: cursor };
    }
    if (!cursor.startsWith(CURSOR_PREFIX)) {
      throw invalidCursor();
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(cursor.slice(CURSOR_PREFIX.length));
    } catch {
      throw invalidCursor();
    }
    if (!Array.isArray(parsed) || parsed.length !== orders.length + 1) {
      throw invalidCursor();
    }
    return {
      values: parsed.slice(0, -1) as OrderValue[],
      id: String(parsed.at(-1)),
    };
  };

  return {
    sort(nodes: readonly GraphNode[]): GraphNode[] {
      return nodes
        .map((node) => ({ node, key: keyOf(node) }))
        .sort((left, right) => compare(left.key, right.key))
        .map(({ node }) => node);
    },
    /** Índice del primer nodo posterior al cursor. */
    startAfter(sorted: readonly GraphNode[], cursor: string): number {
      const key = decode(cursor);
      const index = sorted.findIndex((node) => compare(keyOf(node), key) > 0);
      return index === -1 ? sorted.length : index;
    },
    cursorOf(node: GraphNode): string {
      const { values, id } = keyOf(node);
      return orders.length === 0
        ? id
        : `${CURSOR_PREFIX}${JSON.stringify([...values, id])}`;
    },
  };
}
