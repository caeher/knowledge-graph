import type {
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import {
  isDocumentContentKey,
  REDACTED_DOCUMENT_PLACEHOLDER,
  type LogRedactionOptions,
} from './log-redaction.js';
import {
  isSecretRef,
  isSensitiveConfigKey,
  SECRET_REF_KIND,
} from './secrets.js';

export type SerializeForJsonOptions = LogRedactionOptions;

export const REDACTED_SECRET_PLACEHOLDER = '[redacted]' as const;

export interface SerializedSecretRef {
  readonly kind: typeof SECRET_REF_KIND;
  readonly id: string;
}

export function serializeSecretRef(id: string): JsonObject {
  return { kind: SECRET_REF_KIND, id };
}

function hasJsonMethod(value: object): value is { toJSON: () => unknown } {
  return (
    'toJSON' in value &&
    typeof (value as { toJSON: unknown }).toJSON === 'function'
  );
}

function serializeUnknown(
  value: unknown,
  seen: WeakSet<object>,
  options: SerializeForJsonOptions | undefined,
): JsonValue | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }

  if (typeof value === 'bigint') {
    return value.toString();
  }

  if (typeof value === 'function') {
    return undefined;
  }

  if (isSecretRef(value)) {
    return serializeSecretRef(value.id);
  }

  if (typeof value === 'object') {
    if (seen.has(value)) {
      return '[Circular]';
    }
    // Solo contiene los ancestros: una referencia compartida no es un ciclo.
    seen.add(value);
    try {
      return serializeObject(value, seen, options);
    } finally {
      seen.delete(value);
    }
  }

  return String(value);
}

function serializeObject(
  value: object,
  seen: WeakSet<object>,
  options: SerializeForJsonOptions | undefined,
): JsonValue | undefined {
  const includeDocumentContent = options?.includeDocumentContent ?? false;
  if (hasJsonMethod(value)) {
    const json = value.toJSON();
    // La salida de toJSON también puede contener secretos o texto documental.
    return json === value
      ? serializeEntries(value, seen, options, includeDocumentContent)
      : serializeUnknown(json, seen, options);
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
    };
  }

  if (Array.isArray(value)) {
    return value
      .map((entry) => serializeUnknown(entry, seen, options))
      .filter((entry): entry is JsonValue => entry !== undefined);
  }

  return serializeEntries(value, seen, options, includeDocumentContent);
}

function serializeEntries(
  value: object,
  seen: WeakSet<object>,
  options: SerializeForJsonOptions | undefined,
  includeDocumentContent: boolean,
): JsonObject {
  const output: Record<string, JsonValue> = {};
  for (const [key, entry] of Object.entries(value)) {
    const hasValue =
      entry !== undefined && entry !== null && typeof entry !== 'boolean';
    // `credential` solo describe la referencia, cuyo id no es secreto.
    const isNamedReference = isSecretRef(entry) && /credentials?$/i.test(key);

    if (hasValue && !isNamedReference && isSensitiveConfigKey(key)) {
      output[key] = REDACTED_SECRET_PLACEHOLDER;
      continue;
    }

    if (
      hasValue &&
      typeof entry !== 'number' &&
      !isSecretRef(entry) &&
      !includeDocumentContent &&
      isDocumentContentKey(key)
    ) {
      output[key] = REDACTED_DOCUMENT_PLACEHOLDER;
      continue;
    }

    const serialized = serializeUnknown(entry, seen, options);
    if (serialized !== undefined) {
      output[key] = serialized;
    }
  }

  return output;
}

/** Serializa configuración u otros valores para logs o JSON sin exponer secretos. */
export function serializeForJson(
  value: unknown,
  options?: SerializeForJsonOptions,
): JsonValue {
  const serialized = serializeUnknown(value, new WeakSet(), options);
  if (serialized === undefined) {
    return null;
  }
  return serialized;
}

export function stringifyForJson(
  value: unknown,
  options?: SerializeForJsonOptions,
): string {
  return JSON.stringify(serializeForJson(value, options));
}

/** Serializa campos de log con redacción de secretos y contenido documental. */
export function serializeForLog(
  value: unknown,
  options?: LogRedactionOptions,
): JsonValue {
  return serializeForJson(value, options);
}
