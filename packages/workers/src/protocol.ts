import {
  KnowledgeGraphCancelledError,
  KnowledgeGraphConfigurationError,
  KnowledgeGraphConflictError,
  KnowledgeGraphNotFoundError,
  KnowledgeGraphProviderError,
  KnowledgeGraphTimeoutError,
  KnowledgeGraphUnsupportedCapabilityError,
  KnowledgeGraphValidationError,
  isKnowledgeGraphError,
  type KnowledgeGraphError,
  type KnowledgeGraphErrorCode,
  type ValidationIssue,
} from '@caeher/knowledge-graph-contracts';

import type { PackedInput, PackedLayout } from './pack-graph.js';

export type WorkerMethod = 'run' | 'detect' | 'compute' | 'step';

export interface PackedProgress {
  readonly layout: PackedLayout;
  readonly rest: object;
}

export interface WorkerRequest {
  readonly id: number;
  readonly provider: string;
  readonly version: string;
  readonly method: WorkerMethod;
  readonly workspaceRoot: string;
  readonly executionId: string;
  /** Falta si el worker ya tiene la entrada de un paso anterior. */
  readonly input?: PackedInput | undefined;
  /** Solo en `step`: permite reutilizar la entrada y el último estado. */
  readonly session?: number | undefined;
  /** Estado del que parte `step`: el número del último o el estado completo. */
  readonly progress?: number | PackedProgress | undefined;
  readonly options?: unknown;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface PackedError {
  readonly name: string;
  readonly message: string;
  readonly stack?: string | undefined;
  readonly code?: KnowledgeGraphErrorCode | undefined;
  readonly retryable?: boolean | undefined;
  readonly context?: KnowledgeGraphError['context'];
  readonly issues?: readonly ValidationIssue[] | undefined;
}

export type WorkerResponse =
  | { readonly type: 'ready' }
  | {
      readonly type: 'log';
      readonly id: number;
      readonly level: LogLevel;
      readonly message: string;
      readonly context?: unknown;
    }
  | { readonly type: 'result'; readonly id: number; readonly value: unknown }
  | {
      readonly type: 'layout';
      readonly id: number;
      readonly layout: PackedLayout;
    }
  | {
      readonly type: 'progress';
      readonly id: number;
      readonly token: number;
      readonly progress: PackedProgress;
    }
  /** El worker ya no guarda la sesión: hay que enviarla completa. */
  | { readonly type: 'missing'; readonly id: number }
  | {
      readonly type: 'error';
      readonly id: number;
      readonly error: PackedError;
    };

/** Los errores pierden su clase al cambiar de hilo: se envía lo necesario para rehacerlos. */
export function packError(error: unknown): PackedError {
  if (isKnowledgeGraphError(error)) {
    const { context, issues } = error.toJSON();
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
      code: error.code,
      retryable: error.retryable,
      ...(context === undefined ? {} : { context }),
      issues: issues as readonly ValidationIssue[] | undefined,
    };
  }
  return error instanceof Error
    ? { name: error.name, message: error.message, stack: error.stack }
    : { name: 'Error', message: String(error) };
}

function createError(packed: PackedError): Error {
  const { code, message, context, retryable, issues } = packed;
  const options = { context, retryable };
  switch (code) {
    case undefined: {
      const error = new Error(message);
      error.name = packed.name;
      return error;
    }
    case 'validation':
      return new KnowledgeGraphValidationError(issues ?? [], { context });
    case 'configuration':
      return new KnowledgeGraphConfigurationError(message, options);
    case 'provider':
      return new KnowledgeGraphProviderError(message, options);
    case 'timeout':
      return new KnowledgeGraphTimeoutError(message, options);
    case 'cancelled':
      return new KnowledgeGraphCancelledError(message, options);
    case 'unsupported_capability':
      return new KnowledgeGraphUnsupportedCapabilityError(message, options);
    case 'conflict':
      return new KnowledgeGraphConflictError(message, options);
    case 'not_found':
      return new KnowledgeGraphNotFoundError(message, options);
    default: {
      const _exhaustive: never = code;
      return _exhaustive;
    }
  }
}

export function unpackError(packed: PackedError): Error {
  const error = createError(packed);
  if (packed.stack !== undefined) {
    error.stack = packed.stack;
  }
  return error;
}
