import type { JsonValue } from '@caeher/knowledge-graph-graph-model';

import { GraphsonSerializationError } from './errors.js';
import type { GraphsonTypedValue } from './types.js';

export function typed(type: string, value: unknown): GraphsonTypedValue {
  return { '@type': type, '@value': value };
}

export function isTypedValue(value: unknown): value is GraphsonTypedValue {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const record = value as { readonly [key: string]: unknown };
  return typeof record['@type'] === 'string' && '@value' in record;
}

function unwrapMap(inner: unknown): { [key: string]: unknown } {
  if (!Array.isArray(inner)) {
    throw new GraphsonSerializationError(
      'g:Map @value must be an array of pairs.',
    );
  }
  const entries: [string, unknown][] = [];
  for (let index = 0; index < inner.length; index += 2) {
    const key = unwrapTyped(inner[index]);
    if (typeof key !== 'string' && typeof key !== 'number') {
      throw new GraphsonSerializationError(
        'g:Map keys must be strings or numbers.',
      );
    }
    entries.push([String(key), unwrapTyped(inner[index + 1])]);
  }
  return Object.fromEntries(entries);
}

/** Quita los envoltorios de tipo, incluidos los extendidos (`gx:`). */
export function unwrapTyped(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => unwrapTyped(item));
  }
  if (isTypedValue(value)) {
    return value['@type'] === 'g:Map'
      ? unwrapMap(value['@value'])
      : unwrapTyped(value['@value']);
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [key, unwrapTyped(nested)]),
    );
  }
  return value;
}

/** Los tipos `g:List` y `g:Map` existen desde la versión 3.0. */
export function wrapJsonValue(
  value: JsonValue,
  version: '2.0' | '3.0',
): unknown {
  if (typeof value === 'number') {
    return typed('g:Double', value);
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    const items = value.map((item) => wrapJsonValue(item, version));
    return version === '3.0' ? typed('g:List', items) : items;
  }
  const entries = Object.entries(value).map(
    ([key, nested]): [string, unknown] => [key, wrapJsonValue(nested, version)],
  );
  return version === '3.0'
    ? typed('g:Map', entries.flat())
    : Object.fromEntries(entries);
}
