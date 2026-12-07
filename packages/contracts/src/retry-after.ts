import type { KnowledgeGraphErrorContext } from './errors.js';
import { KnowledgeGraphProviderError } from './errors.js';
import type { KnowledgeGraphErrorOptions } from './errors.js';

const RETRY_AFTER_MS_KEY = 'retryAfterMs';
const RETRY_AFTER_SECONDS_KEY = 'retryAfterSeconds';
const RETRY_AFTER_HEADER_KEY = 'retryAfterHeader';

/**
 * Interpreta un número en la unidad indicada; las fechas HTTP se convierten
 * siempre al tiempo restante en milisegundos.
 */
function parseDelayMs(value: unknown, unitMs = 1): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.ceil(value * unitMs);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return undefined;
    }
    const asNumber = Number(trimmed);
    if (Number.isFinite(asNumber) && asNumber > 0) {
      return Math.ceil(asNumber * unitMs);
    }
    if (Number.isFinite(asNumber)) {
      return undefined;
    }
    const asDate = Date.parse(trimmed);
    if (Number.isFinite(asDate)) {
      const delta = asDate - Date.now();
      return delta > 0 ? delta : undefined;
    }
  }
  return undefined;
}

/**
 * Lee un intervalo de espera sugerido desde el contexto de un error (p. ej. cabecera Retry-After).
 */
export function readRetryAfterMs(
  context: KnowledgeGraphErrorContext | undefined,
): number | undefined {
  if (context === undefined) {
    return undefined;
  }

  const directMs = parseDelayMs(context[RETRY_AFTER_MS_KEY]);
  if (directMs !== undefined) {
    return directMs;
  }

  const seconds = parseDelayMs(context[RETRY_AFTER_SECONDS_KEY], 1_000);
  if (seconds !== undefined) {
    return seconds;
  }

  // La cabecera Retry-After expresa segundos o una fecha HTTP.
  const fromHeader = parseDelayMs(context[RETRY_AFTER_HEADER_KEY], 1_000);
  if (fromHeader !== undefined) {
    return fromHeader;
  }

  if (context['httpStatus'] === 429) {
    const generic = parseDelayMs(context['retryAfter'], 1_000);
    if (generic !== undefined) {
      return generic;
    }
  }

  return undefined;
}

/**
 * Error de provider por límite de tasa (HTTP 429), marcado como reintetable con Retry-After.
 */
export function createRateLimitProviderError(
  message: string,
  retryAfterMs: number,
  options?: Omit<KnowledgeGraphErrorOptions, 'retryable'> | undefined,
): KnowledgeGraphProviderError {
  return new KnowledgeGraphProviderError(message, {
    ...options,
    retryable: true,
    context: {
      ...options?.context,
      httpStatus: 429,
      [RETRY_AFTER_MS_KEY]: Math.ceil(retryAfterMs),
    },
  });
}
