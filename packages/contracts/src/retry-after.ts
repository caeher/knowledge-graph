import type { KnowledgeGraphErrorContext } from './errors.js';
import { KnowledgeGraphProviderError } from './errors.js';
import type { KnowledgeGraphErrorOptions } from './errors.js';

const RETRY_AFTER_MS_KEY = 'retryAfterMs';
const RETRY_AFTER_SECONDS_KEY = 'retryAfterSeconds';
const RETRY_AFTER_HEADER_KEY = 'retryAfterHeader';

function parsePositiveMs(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.ceil(value);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return undefined;
    }
    const asNumber = Number(trimmed);
    if (Number.isFinite(asNumber) && asNumber > 0) {
      return Math.ceil(asNumber);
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

  const directMs = parsePositiveMs(context[RETRY_AFTER_MS_KEY]);
  if (directMs !== undefined) {
    return directMs;
  }

  const seconds = parsePositiveMs(context[RETRY_AFTER_SECONDS_KEY]);
  if (seconds !== undefined) {
    return Math.ceil(seconds * 1_000);
  }

  const header = context[RETRY_AFTER_HEADER_KEY];
  const fromHeader = parsePositiveMs(header);
  if (fromHeader !== undefined) {
    return fromHeader;
  }

  if (context['httpStatus'] === 429) {
    const generic = parsePositiveMs(context['retryAfter']);
    if (generic !== undefined) {
      return generic < 86_400 ? Math.ceil(generic * 1_000) : generic;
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
