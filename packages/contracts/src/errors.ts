import type {
  JsonObject,
  JsonValue,
} from '@caeher/knowledge-graph-graph-model';

import {
  defaultRetryableForCode,
  type KnowledgeGraphErrorCode,
} from './error-codes.js';
import { serializeForJson } from './serialize.js';

export type KnowledgeGraphErrorContext = Record<string, unknown>;

export interface ValidationIssue {
  readonly path: string;
  readonly reason: string;
}

export interface KnowledgeGraphErrorOptions {
  readonly retryable?: boolean | undefined;
  readonly cause?: unknown;
  readonly context?: KnowledgeGraphErrorContext | undefined;
}

export interface SerializedKnowledgeGraphError {
  readonly name: string;
  readonly code: KnowledgeGraphErrorCode;
  readonly message: string;
  readonly retryable: boolean;
  readonly context?: JsonObject;
  readonly cause?: JsonObject;
  readonly issues?: readonly JsonObject[];
}

function validationIssuesToJson(
  issues: readonly ValidationIssue[],
): readonly JsonObject[] {
  return issues.map((issue) => ({
    path: issue.path,
    reason: issue.reason,
  }));
}

function serializeCause(cause: unknown): JsonObject | undefined {
  if (cause === undefined) {
    return undefined;
  }
  const serialized = serializeForJson(cause);
  if (
    serialized !== null &&
    typeof serialized === 'object' &&
    !Array.isArray(serialized)
  ) {
    return serialized;
  }
  return { value: serialized as JsonValue };
}

export class KnowledgeGraphError extends Error {
  readonly code: KnowledgeGraphErrorCode;
  readonly retryable: boolean;
  readonly context?: KnowledgeGraphErrorContext;

  constructor(
    code: KnowledgeGraphErrorCode,
    message: string,
    options?: KnowledgeGraphErrorOptions,
  ) {
    super(message, { cause: options?.cause });
    this.name = 'KnowledgeGraphError';
    this.code = code;
    this.retryable = options?.retryable ?? defaultRetryableForCode(code);
    if (options?.context !== undefined) {
      this.context = options.context;
    }
  }

  toJSON(): SerializedKnowledgeGraphError {
    const payload: {
      name: string;
      code: KnowledgeGraphErrorCode;
      message: string;
      retryable: boolean;
      context?: JsonObject;
      cause?: JsonObject;
    } = {
      name: this.name,
      code: this.code,
      message: this.message,
      retryable: this.retryable,
    };

    if (this.context !== undefined) {
      const context = serializeForJson(this.context);
      if (
        context !== null &&
        typeof context === 'object' &&
        !Array.isArray(context)
      ) {
        payload.context = context;
      }
    }

    const causePayload = serializeCause(this.cause);
    if (causePayload !== undefined) {
      payload.cause = causePayload;
    }

    return payload;
  }
}

export class KnowledgeGraphValidationError extends KnowledgeGraphError {
  readonly issues: readonly ValidationIssue[];

  constructor(
    issues: readonly ValidationIssue[],
    options?: Omit<KnowledgeGraphErrorOptions, 'retryable'>,
  ) {
    const message =
      issues.length === 0
        ? 'Validation failed.'
        : issues
            .map((issue) =>
              issue.path.length > 0
                ? `${issue.path}: ${issue.reason}`
                : issue.reason,
            )
            .join('; ');
    super('validation', message, { ...options, retryable: false });
    this.name = 'KnowledgeGraphValidationError';
    this.issues = issues;
  }

  override toJSON(): SerializedKnowledgeGraphError {
    return {
      ...super.toJSON(),
      issues: validationIssuesToJson(this.issues),
    };
  }
}

export class KnowledgeGraphConfigurationError extends KnowledgeGraphError {
  constructor(message: string, options?: KnowledgeGraphErrorOptions) {
    super('configuration', message, { ...options, retryable: false });
    this.name = 'KnowledgeGraphConfigurationError';
  }
}

export class KnowledgeGraphProviderError extends KnowledgeGraphError {
  constructor(message: string, options?: KnowledgeGraphErrorOptions) {
    super('provider', message, options);
    this.name = 'KnowledgeGraphProviderError';
  }
}

export class KnowledgeGraphTimeoutError extends KnowledgeGraphError {
  constructor(message: string, options?: KnowledgeGraphErrorOptions) {
    super('timeout', message, { ...options, retryable: true });
    this.name = 'KnowledgeGraphTimeoutError';
  }
}

export class KnowledgeGraphCancelledError extends KnowledgeGraphError {
  constructor(message: string, options?: KnowledgeGraphErrorOptions) {
    super('cancelled', message, { ...options, retryable: false });
    this.name = 'KnowledgeGraphCancelledError';
  }
}

export class KnowledgeGraphUnsupportedCapabilityError extends KnowledgeGraphError {
  constructor(message: string, options?: KnowledgeGraphErrorOptions) {
    super('unsupported_capability', message, { ...options, retryable: false });
    this.name = 'KnowledgeGraphUnsupportedCapabilityError';
  }
}

export class KnowledgeGraphConflictError extends KnowledgeGraphError {
  constructor(message: string, options?: KnowledgeGraphErrorOptions) {
    super('conflict', message, { ...options, retryable: false });
    this.name = 'KnowledgeGraphConflictError';
  }
}

export class KnowledgeGraphNotFoundError extends KnowledgeGraphError {
  constructor(message: string, options?: KnowledgeGraphErrorOptions) {
    super('not_found', message, { ...options, retryable: false });
    this.name = 'KnowledgeGraphNotFoundError';
  }
}

export function isKnowledgeGraphError(
  value: unknown,
): value is KnowledgeGraphError {
  return value instanceof KnowledgeGraphError;
}
