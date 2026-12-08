import type { JsonValue } from '@caeher/knowledge-graph-contracts';
import { serializeCanonicalJson } from '@caeher/knowledge-graph-graph-model';

import { sha256Hex } from './digest.js';

/** El valor no sobrevive intacto a JSON, así que no puede guardarse en caché. */
export class UncacheableValueError extends Error {
  constructor(path: string, reason: string) {
    super(`Value at "${path}" cannot be cached: ${reason}.`);
    this.name = 'UncacheableValueError';
  }
}

function convert(
  value: unknown,
  path: string,
  ancestors: Set<object>,
): JsonValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new UncacheableValueError(path, 'it is not a finite number');
    }
    return value;
  }
  if (typeof value !== 'object') {
    throw new UncacheableValueError(path, `${typeof value} is not JSON`);
  }
  if (ancestors.has(value)) {
    throw new UncacheableValueError(path, 'it is circular');
  }
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item, index) =>
        convert(item, `${path}[${String(index)}]`, ancestors),
      );
    }
    const prototype: unknown = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new UncacheableValueError(path, 'it is not a plain object');
    }
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .map(([key, entry]) => [
          key,
          convert(entry, `${path}.${key}`, ancestors),
        ]),
    );
  } finally {
    ancestors.delete(value);
  }
}

/**
 * Copia JSON exacta y sin redactar. `serializeForJson` no sirve aquí: oculta el texto
 * documental y la caché devolvería `[redacted:document]`.
 */
export function toStrictJson(value: unknown): JsonValue {
  return convert(value, '$', new Set());
}

export async function canonicalHash(value: unknown): Promise<string> {
  return sha256Hex(
    value === undefined ? '' : serializeCanonicalJson(toStrictJson(value)),
  );
}
