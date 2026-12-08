import type { FluentGraphQuery } from '@caeher/knowledge-graph-query-engine';

import type { QueryExtension } from './types.js';

type AnyFunction = (...args: unknown[]) => unknown;

function isQuery(value: unknown): value is FluentGraphQuery {
  return (
    typeof value === 'object' &&
    value !== null &&
    'definition' in value &&
    'asSubgraph' in value &&
    'execute' in value
  );
}

/**
 * Añade los métodos de los plugins a una consulta y a todas las que se deriven de ella. La
 * extensión también recibe la consulta ampliada, así que puede usar otras.
 */
export function extendQuery(
  query: FluentGraphQuery,
  find: (name: string) => QueryExtension | undefined,
): FluentGraphQuery {
  const wrap = (value: unknown): unknown =>
    isQuery(value) ? extendQuery(value, find) : value;
  const extended: FluentGraphQuery = new Proxy(query, {
    get(target, key) {
      const extension =
        typeof key === 'string' && !(key in target) ? find(key) : undefined;
      if (extension !== undefined) {
        return (...args: never[]) => wrap(extension(extended, ...args));
      }
      const value: unknown = Reflect.get(target, key);
      return typeof value === 'function'
        ? (...args: unknown[]) =>
            wrap((value as AnyFunction).apply(target, args))
        : value;
    },
    has: (target, key) =>
      key in target || (typeof key === 'string' && find(key) !== undefined),
  });
  return extended;
}
