import {
  createRateLimitProviderError,
  KnowledgeGraphCancelledError,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphNotFoundError,
  KnowledgeGraphProviderError,
  KnowledgeGraphTimeoutError,
  KnowledgeGraphValidationError,
} from '@caeher/knowledge-graph-contracts';

import type { KgeErrorBody } from './protocol/types.js';
import {
  readRecord,
  readRequiredString,
  type ValidationIssue,
} from './protocol/validate-common.js';

function readRetryAfterMs(headers: Headers): number | undefined {
  const header = headers.get('retry-after');
  if (header === null) {
    return undefined;
  }
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.ceil(seconds * 1_000);
  }
  const dateMs = Date.parse(header);
  if (Number.isFinite(dateMs)) {
    const delta = dateMs - Date.now();
    return delta > 0 ? delta : undefined;
  }
  return undefined;
}

function parseErrorFields(payload: unknown): ValidationIssue[] | undefined {
  const root = readRecord(payload, 'error', []);
  const fieldsRaw = root?.fields;
  if (!Array.isArray(fieldsRaw)) {
    return undefined;
  }
  const fields: ValidationIssue[] = [];
  for (let index = 0; index < fieldsRaw.length; index += 1) {
    const entry = readRecord(
      fieldsRaw[index],
      `error.fields[${String(index)}]`,
      [],
    );
    if (entry === undefined) {
      continue;
    }
    const path = readRequiredString(
      entry,
      'path',
      `error.fields[${String(index)}]`,
      [],
    );
    const reason = readRequiredString(
      entry,
      'reason',
      `error.fields[${String(index)}]`,
      [],
    );
    if (path !== undefined && reason !== undefined) {
      fields.push({ path, reason });
    }
  }
  return fields.length > 0 ? fields : undefined;
}

export function tryParseKgeErrorBody(
  bodyText: string,
): KgeErrorBody | undefined {
  try {
    const payload = JSON.parse(bodyText) as unknown;
    const issues: ValidationIssue[] = [];
    const envelope = readRecord(payload, 'body', issues);
    const root = readRecord(envelope?.error, 'error', issues);
    if (root === undefined) {
      return undefined;
    }
    const code = readRequiredString(root, 'code', 'error', issues);
    const message = readRequiredString(root, 'message', 'error', issues);
    if (code === undefined || message === undefined) {
      return undefined;
    }
    const fields = parseErrorFields(root);
    return {
      error: {
        code,
        message,
        ...(fields !== undefined ? { fields } : {}),
      },
    };
  } catch {
    return undefined;
  }
}

export function mapKgeHttpError(
  providerKind: string,
  providerName: string,
  status: number,
  bodyText: string,
  headers: Headers,
  cause?: unknown,
): never {
  const parsed = tryParseKgeErrorBody(bodyText);
  if (parsed !== undefined && parsed.error.code === 'validation_error') {
    const fields = parsed.error.fields ?? [
      { path: 'request', reason: parsed.error.message },
    ];
    throw new KnowledgeGraphValidationError(fields, { cause });
  }

  const context: Record<string, unknown> = {
    provider: providerKind,
    name: providerName,
    httpStatus: status,
    body: bodyText.slice(0, 2_000),
    ...(parsed !== undefined ? { errorCode: parsed.error.code } : {}),
  };

  switch (status) {
    case 401:
    case 403:
      throw new KnowledgeGraphConfigurationError(
        'Knowledge Graph Extraction HTTP service rejected credentials.',
        { cause, context },
      );
    case 404:
      throw new KnowledgeGraphNotFoundError(
        'Knowledge Graph Extraction HTTP resource was not found.',
        { cause, context },
      );
    case 408:
      throw new KnowledgeGraphTimeoutError(
        'Knowledge Graph Extraction HTTP request timed out.',
        { cause, context },
      );
    case 429: {
      const retryAfterMs = readRetryAfterMs(headers) ?? 1_000;
      throw createRateLimitProviderError(
        'Knowledge Graph Extraction HTTP rate limit exceeded.',
        retryAfterMs,
        { cause, context },
      );
    }
    default:
      break;
  }

  // 501 indica una operación no implementada: repetirla no la arregla.
  if (status >= 500 && status !== 501) {
    throw new KnowledgeGraphProviderError(
      'Knowledge Graph Extraction HTTP service returned a server error.',
      { cause, context, retryable: true },
    );
  }

  throw new KnowledgeGraphProviderError(
    `Knowledge Graph Extraction HTTP request failed with status ${String(status)}.`,
    { cause, context, retryable: false },
  );
}

export function throwIfKgeAborted(signal: AbortSignal, message: string): void {
  if (signal.aborted) {
    throw new KnowledgeGraphCancelledError(message);
  }
}
