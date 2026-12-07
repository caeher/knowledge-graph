import type { JsonValue } from '@knowledge-graph/graph-model';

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
  const result: { [key: string]: unknown } = {};
  for (let index = 0; index < inner.length; index += 2) {
    const key = unwrapTyped(inner[index]);
    const value = unwrapTyped(inner[index + 1]);
    if (typeof key !== 'string') {
      throw new GraphsonSerializationError('g:Map keys must be strings.');
    }
    result[key] = value;
  }
  return result;
}

export function unwrapTyped(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => unwrapTyped(item));
  }
  if (!isTypedValue(value)) {
    if (value !== null && typeof value === 'object') {
      const record = value as { readonly [key: string]: unknown };
      const result: { [key: string]: unknown } = {};
      for (const [key, nested] of Object.entries(record)) {
        result[key] = unwrapTyped(nested);
      }
      return result;
    }
    return value;
  }
  const type = value['@type'];
  const inner = value['@value'];
  switch (type) {
    case 'g:List':
      return Array.isArray(inner)
        ? inner.map((item) => unwrapTyped(item))
        : unwrapTyped(inner);
    case 'g:Map':
      return unwrapMap(inner);
    case 'g:Double':
    case 'g:Float':
    case 'g:Int32':
    case 'g:Int64':
    case 'g:Timestamp':
    case 'g:Date':
    case 'g:UUID':
    case 'g:String':
    case 'g:Vertex':
    case 'g:Edge':
    case 'g:VertexProperty':
    case 'g:Property':
      return unwrapTyped(inner);
    default:
      throw new GraphsonSerializationError(
        `Unsupported GraphSON type "${type}".`,
      );
  }
}

export function wrapJsonValue(value: JsonValue): unknown {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    return typed('g:Double', value);
  }
  if (Array.isArray(value)) {
    return typed(
      'g:List',
      value.map((item) => wrapJsonValue(item)),
    );
  }
  const entries: unknown[] = [];
  for (const [key, nested] of Object.entries(value)) {
    entries.push(key, wrapJsonValue(nested));
  }
  return typed('g:Map', entries);
}

export function wrapPlainProperties(
  value: { readonly [key: string]: unknown },
  version: '2.0' | '3.0',
): unknown {
  void version;
  const entries: unknown[] = [];
  for (const [key, nested] of Object.entries(value)) {
    entries.push(key, wrapUnknown(nested));
  }
  return typed('g:Map', entries);
}

function wrapUnknown(value: unknown): unknown {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    return typed('g:Double', value);
  }
  if (Array.isArray(value)) {
    return typed(
      'g:List',
      value.map((item) => wrapUnknown(item)),
    );
  }
  if (value !== null && typeof value === 'object') {
    return wrapPlainProperties(
      value as { readonly [key: string]: unknown },
      '3.0',
    );
  }
  return value;
}
