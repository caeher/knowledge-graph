import type { JsonValue } from './json.js';

function isPlainObject(
  value: JsonValue,
): value is { readonly [key: string]: JsonValue } {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function serializeValue(value: JsonValue): string {
  if (value === null) {
    return 'null';
  }
  const valueType = typeof value;
  if (
    valueType === 'string' ||
    valueType === 'boolean' ||
    valueType === 'number'
  ) {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    const items = value.map((item) => serializeValue(item));
    return `[${items.join(',')}]`;
  }
  if (!isPlainObject(value)) {
    return 'null';
  }
  const record = value;
  const keys = Object.keys(record).sort();
  const parts: string[] = [];
  for (const key of keys) {
    parts.push(
      `${JSON.stringify(key)}:${serializeValue(record[key] as JsonValue)}`,
    );
  }
  return `{${parts.join(',')}}`;
}

/** Recorre el valor JSON y ordena las claves de objetos de forma recursiva. */
export function canonicalizeJsonValue(value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeJsonValue(item));
  }
  if (!isPlainObject(value)) {
    return value;
  }
  const keys = Object.keys(value).sort();
  const result: { [key: string]: JsonValue } = {};
  for (const key of keys) {
    result[key] = canonicalizeJsonValue(value[key] as JsonValue);
  }
  return result;
}

/**
 * Serialización JSON determinista (claves ordenadas lexicográficamente en cada objeto).
 * No usa `JSON.stringify` en objetos porque reordena índices array-like.
 */
export function serializeCanonicalJson(value: JsonValue): string {
  return serializeValue(canonicalizeJsonValue(value));
}
